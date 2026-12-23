"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { inspectStream } = require("./neemo-order-stream.cjs");

const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const root = "C:/NeemoConnect/appjar";
const MAX_FILE = 1024 * 1024;
let cache = null;

function clean(value, limit) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f<>]/u.test(value)) return null;
  const text = value.trim().replace(/\s+/g, " ");
  return text.length > 0 && text.length <= limit ? text : null;
}

function paymentAction(fields) {
  const method = clean(fields.paymentMethod, 100) || '';
  const onlineMethod = clean(fields.paymentOnlineMethod, 100) || '';
  const description = (method+' '+onlineMethod).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (/\bpix\b/.test(description)) return 'pix';
  if (fields.paymentOnline === true) return 'online';
  if (fields.paymentOnline !== false) return null;
  if (/\b(dinheiro|especie)\b/.test(description)) return 'dinheiro';
  if (/\b(cartao|credito|debito|visa|mastercard|elo|maquininha)\b/.test(description)) return 'levar_maquina';
  return null;
}
function paymentFields(fields) {
  const raw=fields.total?.fields?.value;
  const phone=clean(fields.phone,40);
  return {forma_pagamento:clean(fields.paymentMethod,70)||clean(fields.paymentOnlineMethod,70),pagamento_online:typeof fields.paymentOnline==='boolean'?fields.paymentOnline:null,valor_pedido:typeof raw==='number'&&Number.isFinite(raw)&&raw>=0&&raw<=100000?Math.round(raw*100)/100:null,contato:phone&&/^[+0-9() .-]{8,40}$/.test(phone)?phone:null,observacao_entrega:clean(fields.clientObservacao,120)};
}

/** Ponto da entrega marcado no app, como "lat,lon". Longe de São Paulo é erro de cadastro, não destino. */
function markedPoint(fields) {
  const [lat, lon] = [fields.latitude, fields.longitude].map(v => (/^\s*-?\d{1,3}\.\d{3,}\s*$/.test(String(v)) ? Number(v) : NaN));
  return Math.abs(lat + 23.58) < 0.4 && Math.abs(lon + 46.68) < 0.4 ? lat.toFixed(5) + "," + lon.toFixed(5) : null;
}

function project(fields) {
  const street = clean(fields.street, 115), number = clean(fields.number, 19);
  if (!street || !number) return null;
  const route = `${street}, ${number}`;
  const address = [route, clean(fields.complement, 65), clean(fields.neighborhood, 60), clean(fields.city, 45)].filter(Boolean).join(" · ");
  return { route, address, point: markedPoint(fields), name: clean(fields.name, 100), payment: paymentAction(fields), ...paymentFields(fields) };
}

function matchOrders(orders, native, now, targetDay=localDay.format(now)) {
  const today = targetDay;
  if (![localDay.format(now),localDay.format(now-86400000)].includes(today)) return new Map();
  if (native?.estado !== "lido" || !Array.isArray(native.pedidos)) return new Map();
  const byNumber = new Map();
  for (const order of orders) {
    if (order.day !== today) continue;
    if (byNumber.has(order.number)) byNumber.set(order.number, null);
    else byNumber.set(order.number, order);
  }
  const matches = new Map(), refsByNumber = new Set(), duplicated = new Set();
  for (const p of native.pedidos) {
    if (p.origem !== "DLV_NMO" || p.dia !== today || !/^[0-9]{1,12}$/.test(p.codigo_curto || "") ||
        !/^0001\|01\|[a-zA-Z0-9_-]{1,40}\|[a-zA-Z0-9_-]{1,40}$/.test(p.chave || "")) continue;
    if (refsByNumber.has(p.codigo_curto)) duplicated.add(p.codigo_curto);
    refsByNumber.add(p.codigo_curto);
    const order = byNumber.get(p.codigo_curto);
    const observed = Date.parse(p.observado_em || "");
    if (!order || p.retido !== false || !Number.isFinite(observed) || observed > now + 5000) continue;
    matches.set("teknisa:" + p.chave, { ...order.brief, number: order.number, observed });
  }
  for (const [ref, item] of matches) if (duplicated.has(item.number)) matches.delete(ref);
  return matches;
}

function mergeOrderCopies(a,b) {
  if(a.day!==b.day || a.number!==b.number) return null;
  const merged={};
  for(const k of new Set([...Object.keys(a.brief),...Object.keys(b.brief)])) {
    const x=a.brief[k]??null,y=b.brief[k]??null;
    if(x!==null&&y!==null&&x!==y) return null;
    merged[k]=x??y;
  }
  return {day:a.day,number:a.number,brief:merged};
}

function readOrders(sourceRoot, now, {targetDay=localDay.format(now),requirePrinted=true}={}) {
  if (![localDay.format(now),localDay.format(now-86400000)].includes(targetDay)) return [];
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(sourceRoot, "deliveryappconnect.db"), { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=400;");
    const accounts = db.prepare("SELECT DISTINCT out_id FROM accounts WHERE out_id IS NOT NULL").all();
    const printer = db.prepare("SELECT count(*) AS n, sum(CASE WHEN upper(trim(name)) = 'CAIXA' THEN 1 ELSE 0 END) AS cash FROM printers WHERE enable = 1").get();
    if (accounts.length !== 1 || !Number.isSafeInteger(printer.n) || printer.n < 1 || printer.n !== printer.cash) return [];
    const printed = db.prepare("SELECT count(*) AS n FROM printed_orders WHERE order_id = ?");
    const folder = path.join(sourceRoot, "temp");
    const files = fs.readdirSync(folder, { withFileTypes: true }).filter(file => file.isFile() && /^(?:pedido_[0-9]{1,12}|pedidos)\.obj$/.test(file.name));
    if (files.length > 100) return [];
    const today = targetDay, unique = new Map(), conflict = new Set();
    for (const file of files) {
      try {
        const target = path.join(folder, file.name);
        const before = fs.lstatSync(target);
        if (!before.isFile() || before.size < 5 || before.size > MAX_FILE || before.mtimeMs > now + 5000 || before.mtimeMs < now - 48*3600000) continue;
        const bytes = fs.readFileSync(target);
        const after = fs.lstatSync(target);
        if (after.mtimeMs !== before.mtimeMs || after.size !== before.size || bytes.length !== after.size) continue;
        const { result } = inspectStream(bytes);
        const candidates = result?.className === "java.util.ArrayList" ? result.extras : [result];
        for (const order of candidates) {
          if (order?.className !== "deliveryappconnect.models.Order") continue;
          const f = order.fields;
          if (!Number.isSafeInteger(f.id) || f.id < 1 || f.accountId !== accounts[0].out_id || f.formaEntrega?.fields?.value !== 1) continue;
          if (file.name !== "pedidos.obj" && file.name !== `pedido_${f.id}.obj`) continue;
          const number = String(f.orderNumber?.fields?.value ?? "");
          const timestamp = f.date?.extras?.find(value => Buffer.isBuffer(value) && value.length === 8);
          const orderTime = timestamp ? Number(timestamp.readBigInt64BE(0)) : NaN;
          if (!/^[0-9]{1,12}$/.test(number) || !Number.isSafeInteger(orderTime) || orderTime > now + 5000 ||
              localDay.format(orderTime) !== today || (requirePrinted && printed.get(f.id).n < 1)) continue;
          const brief = project(f);
          if (!brief) continue;
          const entry = { day: today, number, brief };
          const previous = unique.get(f.id);
          if (previous) {
            const merged=mergeOrderCopies(previous,entry);
            if (!merged) { conflict.add(f.id); continue; }
            unique.set(f.id,merged);
          } else unique.set(f.id,entry);
        }
      } catch { /* Ignore files replaced during printing or unavailable for reading. */ }
    }
    return [...unique].filter(([id]) => !conflict.has(id)).map(([, order]) => order);
  } finally { db.close(); }
}

function loadNeemoBriefOrders(native,now,refs) {
  const result=new Map(),wanted=new Set(refs);
  for(const targetDay of [localDay.format(now),localDay.format(now-86400000)]) {
    try { for(const [ref,brief] of matchOrders(readOrders(root,now,{targetDay,requirePrinted:false}),native,now,targetDay)) if(wanted.has(ref)) result.set(ref,brief); } catch {}
  }
  return result;
}

function loadNeemoOrders(native, now) {
  try {
    if (!cache || now < cache.at || now - cache.at >= 5000) cache = { at: now, orders: readOrders(root, now) };
    return matchOrders(cache.orders, native, now);
  } catch { return new Map(); }
}

module.exports = { paymentAction, paymentFields, project, readOrders, matchOrders, loadNeemoOrders, loadNeemoBriefOrders, mergeOrderCopies };
