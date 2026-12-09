// Ícones do ecossistema TATÁ (09/12, missão Central). Uma família só: grade 24, traço 1,75, pontas e junções arredondadas,
// sem preenchimento, cor do texto (currentColor). Desenhados para leitura a 20–40 px em celular, touch e TV.
// Uso: iconeTata('delivery') → '<svg …>' (aria-hidden; o rótulo fica no texto ao lado).
export const ICONES=Object.freeze({
 delivery:'<path d="M6 8.5h12l-1 11.5H7z"/><path d="M9.5 8.5V7a2.5 2.5 0 0 1 5 0v1.5"/><path d="M2 12.5h2.5M2.8 15.5h2"/>',
 entregas:'<circle cx="6" cy="18" r="2"/><path d="M8 18c4 0 3.5-5 7.5-5"/><path d="M17 3.5a3.5 3.5 0 0 1 3.5 3.5c0 2.6-3.5 6-3.5 6s-3.5-3.4-3.5-6A3.5 3.5 0 0 1 17 3.5z"/><circle cx="17" cy="7" r=".9"/>',
 salao:'<path d="M3 9.5h18"/><path d="M5.5 9.5V20M18.5 9.5V20M9 14h6"/><path d="M8 9.5c0-2.5 1.8-4.5 4-4.5s4 2 4 4.5"/>',
 'tata-os':'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
 caixa:'<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V5h8v5"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h8"/>',
 academia:'<path d="M2.5 9L12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.5c0 1.4 2.5 3 5.5 3s5.5-1.6 5.5-3V11"/><path d="M21.5 9v5"/>',
 selecao:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6 1.5 0 2.8.5 3.9 1.4"/><path d="M15.5 17l2 2 4-4"/>',
 pulso:'<path d="M3 12.5h3.5l2-5 4 10 2.5-6 1.5 1h4.5"/>',
 avaliacao:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
 previsoes:'<path d="M3 18l5-5 3.5 2.5L15 11"/><path d="M15 11l6-4.5" stroke-dasharray="1.6 2.6"/><path d="M3 21h18"/>',
 reservas:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
 relatorios:'<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9.5 17.5v-3M12.5 17.5v-6M15.5 17.5v-4"/>',
 gestao:'<path d="M4 7h9M18 7h2M4 17h4M13 17h7"/><circle cx="15.5" cy="7" r="2.2"/><circle cx="10.5" cy="17" r="2.2"/>',
 escalas:'<circle cx="12" cy="12.5" r="8"/><path d="M12 8v4.5l3 2"/><path d="M9 2.5h6"/>',
 cardapio:'<path d="M3.5 12.5h17a8.5 8.5 0 0 1-17 0z"/><path d="M13 3.5l-2.5 7M18.5 4l-5.5 6.5"/><path d="M9 21h6"/>',
 avisos:'<path d="M4 10h3l7.5-4.5v13L7 14H4z"/><path d="M7 14v4.5h3"/><path d="M18 9.5a3.5 3.5 0 0 1 0 5"/>',
 estacoes:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20.5h6M12 16v4.5"/><path d="M10 10.5l1.5 1.5 3-3"/>',
 usuarios:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6 1.3 0 2.5.4 3.5 1.1"/><rect x="14.5" y="14.5" width="6.5" height="5.5" rx="1.2"/><path d="M16 14.5V13a1.75 1.75 0 0 1 3.5 0v1.5"/>',
 equipe:'<circle cx="8" cy="8.5" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M2.5 19.5c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5M14 14.6c.7-.4 1.6-.6 2.5-.6 2.6 0 4.5 2 4.5 4.5"/>',
 seta:'<path d="M9 6l6 6-6 6"/>',
 externo:'<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
});
export function iconeTata(nome,{tamanho=24,classe='tata-icone'}={}){
 const d=ICONES[nome];if(!d)return '';
 return '<svg class="'+classe+'" width="'+tamanho+'" height="'+tamanho+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+d+'</svg>';
}
