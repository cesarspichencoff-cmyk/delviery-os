import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {emitirToken} from "../../platform/auth/device-token";
import {issuePilotDelegation,issuePilotTermDelegation,type RegisteredPilotDevice} from "../../platform/auth/pilot-delegation-issuer";
import {authorizePilotEventWrite,authorizePilotTermWrite,PILOT_TERM_SCOPE,PILOT_TERM_AUDIENCE} from "./delegated-authorization";
const now=1792000000,secret="term-lab-only".padEnd(55,"x"),kp=generateKeyPairSync("ed25519");
let device:RegisteredPilotDevice={state:"active",device_id:"LAB-DEVICE",actor_id:"LAB-RIDER",unit_id:"LAB",role:"motoboy_interno"};
const registry={find:async()=>device};
const platform=emitirToken({device_id:device.device_id,actor_id:device.actor_id!,unit_id:device.unit_id,issued_by:"LAB",agora:new Date((now-1)*1000),validade_s:3600,segredo:secret}).token;
const p={platform_token:platform,platform_signing_secret:secret,private_key:kp.privateKey,kid:"lab-key",registry,now_s:now};
const ctx=(bearer:string)=>({bearer,expected_unit_id:"LAB",trusted_public_keys:new Map([["lab-key",kp.publicKey]]),now_epoch_s:now,registry:{check:async()=>device.state==="active"?{decision:"allow" as const,device_id:device.device_id,actor_id:device.actor_id!,unit_id:device.unit_id,role:device.role}:{decision:"deny" as const}}});
let n=0;async function t(name:string,fn:()=>Promise<boolean>){assert.ok(await fn(),name);n++;console.log("OK",name)}
async function main(){const e=await issuePilotDelegation(p),a=await issuePilotTermDelegation(p);assert.ok(e.ok&&a.ok);if(!e.ok||!a.ok)throw Error("issue");
await t("term token exact scope",async()=>{const z=await authorizePilotTermWrite(ctx(a.token));return z.ok&&z.claims.scope===PILOT_TERM_SCOPE&&z.claims.aud===PILOT_TERM_AUDIENCE});
await t("event token cannot accept term",async()=>!(await authorizePilotTermWrite(ctx(e.token))).ok);
await t("term token cannot write events",async()=>!(await authorizePilotEventWrite(ctx(a.token))).ok);
await t("original event remains valid",async()=>(await authorizePilotEventWrite(ctx(e.token))).ok);
await t("platform bearer never accepted by pilot",async()=>!(await authorizePilotTermWrite(ctx(platform))).ok);
await t("wrong unit refused",async()=>!(await authorizePilotTermWrite({...ctx(a.token),expected_unit_id:"OTHER"})).ok);
await t("expiry refused",async()=>!(await authorizePilotTermWrite({...ctx(a.token),now_epoch_s:now+181})).ok);
await t("registry unavailable refused",async()=>!(await authorizePilotTermWrite({...ctx(a.token),registry:{check:async()=>{throw Error("offline")}}})).ok);
device={...device,state:"revoked"};await t("revoked after issue refused",async()=>!(await authorizePilotTermWrite(ctx(a.token))).ok);await t("revoked cannot mint",async()=>!(await issuePilotTermDelegation(p)).ok);
device={...device,state:"active",role:"gerente"};await t("manager cannot mint term token",async()=>!(await issuePilotTermDelegation(p)).ok);await t("role drift refused",async()=>!(await authorizePilotTermWrite(ctx(a.token))).ok);
device={...device,role:"motoboy_interno",actor_id:"OTHER"};await t("actor drift refused",async()=>!(await authorizePilotTermWrite(ctx(a.token))).ok);console.log("TERM_DELEGATION_PASS",n)}
main().catch(e=>{console.error(e.message);process.exitCode=1});
