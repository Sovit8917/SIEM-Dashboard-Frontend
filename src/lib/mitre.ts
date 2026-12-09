// MITRE ATT&CK Enterprise tactic order and the technique names this platform's rules emit.
// This is reference taxonomy only; every count shown next to it comes from the alerts table.
export const TACTICS: { id: string; name: string }[] = [
  { id: 'TA0043', name: 'Reconnaissance' }, { id: 'TA0042', name: 'Resource Development' }, { id: 'TA0001', name: 'Initial Access' },
  { id: 'TA0002', name: 'Execution' }, { id: 'TA0003', name: 'Persistence' }, { id: 'TA0004', name: 'Privilege Escalation' },
  { id: 'TA0005', name: 'Defense Evasion' }, { id: 'TA0006', name: 'Credential Access' }, { id: 'TA0007', name: 'Discovery' },
  { id: 'TA0008', name: 'Lateral Movement' }, { id: 'TA0009', name: 'Collection' }, { id: 'TA0011', name: 'Command and Control' },
  { id: 'TA0010', name: 'Exfiltration' }, { id: 'TA0040', name: 'Impact' },
];
export const TECHNIQUES: Record<string, string> = {
  T1190: 'Exploit Public-Facing Application', T1059: 'Command and Scripting Interpreter', T1204: 'User Execution',
  T1068: 'Exploitation for Privilege Escalation', T1071: 'Application Layer Protocol', T1110: 'Brute Force',
  T1078: 'Valid Accounts', T1046: 'Network Service Discovery', T1048: 'Exfiltration Over Alternative Protocol',
};
export const techniqueName = (id: string) => TECHNIQUES[id] ?? 'Technique';
