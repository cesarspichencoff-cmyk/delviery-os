'use strict';
// Registra DeliveryOS-Itaim-Supervisor no Agendador: no logon (+2 min) e a cada 5 min, oculta, sem instância dupla,
// sem parar na bateria, recupera passada perdida. Usuário atual, token interativo, sem elevação.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const S = __dirname, NOME = 'DeliveryOS-Itaim-Supervisor';
const user = cp.execFileSync('whoami', { windowsHide: true, encoding: 'utf8' }).trim();
const vbs = path.join(S, 'supervisor-itaim.vbs');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>DeliveryOS Itaim: supervisor do caixa (recuperação pelos caminhos existentes, conferência de partida, instalações só nas janelas). Uma passada curta a cada 5 min.</Description>
    <URI>\\${NOME}</URI>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${esc(user)}</UserId>
      <Delay>PT2M</Delay>
    </LogonTrigger>
    <TimeTrigger>
      <Enabled>true</Enabled>
      <StartBoundary>2026-12-07T14:00:00</StartBoundary>
      <Repetition>
        <Interval>PT5M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${esc(user)}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>true</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT1H</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>wscript.exe</Command>
      <Arguments>//B //Nologo "${esc(vbs)}"</Arguments>
      <WorkingDirectory>${esc(S)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
const arq = path.join(S, NOME + '.xml');
fs.writeFileSync(arq, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml.replace(/\n/g, '\r\n'), 'utf16le')]));
if (process.argv.includes('--so-xml')) { console.log('xml ' + arq); process.exit(0); }
const r = cp.spawnSync('schtasks.exe', ['/Create', '/TN', NOME, '/XML', arq, '/F'], { windowsHide: true, encoding: 'latin1' });
console.log(JSON.stringify({ criar: r.status, saida: (r.stdout + r.stderr).trim() }));
const q = cp.spawnSync('schtasks.exe', ['/Query', '/TN', NOME, '/V', '/FO', 'LIST'], { windowsHide: true, encoding: 'latin1' });
console.log((q.stdout || q.stderr).trim().split(/\r?\n/).filter(l => /Nome da tarefa|TaskName|Status|Executar como|Run As|Hor.rio da pr|Next Run|Tarefa a ser|Task To Run|Repetir|Repeat|Modo de logon|Logon Mode/i.test(l)).join('\n'));
