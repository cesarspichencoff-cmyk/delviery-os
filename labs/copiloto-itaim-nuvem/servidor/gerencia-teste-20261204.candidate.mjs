export function managementTrial(account, now = Date.now()) {
  return now < Date.parse('2026-12-04T21:00:00Z') && account?.email === 'atendimento@tatasushi.com.br' && account.username === 'atendimento' && account.sector === 'delivery' && account.kind === 'sector_station' && account.status === 'active';
}
