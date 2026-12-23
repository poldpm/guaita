// Els avisos de Claude: que diguin de quina feina parlen i què ha passat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Claude, textAvis, descriuEina } from '../lib/claude.js';

const base = { session_id: 's1', cwd: '/feina/nutri' };
function prepara() {
  const c = new Claude({ claude: { esperaMaxima: 15 } });
  const avisos = [];
  c.on('avis', (a) => avisos.push(a));
  c.esdeveniment({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'Afegeix la gràfica' });
  return { c, avisos };
}

test('en acabar, l’avís porta el projecte, l’encàrrec i el missatge sencer amb paràgrafs', () => {
  const { c, avisos } = prepara();
  c.esdeveniment({ ...base, hook_event_name: 'Stop', last_assistant_message: '**Fet.**\n\n- Una\n- Dues\n\n' + 'x'.repeat(400) });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].projecte, 'nutri');
  assert.equal(avisos[0].encarrec, 'Afegeix la gràfica');
  assert.ok(avisos[0].text.startsWith('Fet.\n\n• Una\n• Dues\n\n'), avisos[0].text);
  assert.ok(avisos[0].text.endsWith('x'.repeat(400)));
});

test('quan espera, l’avís diu què volia fer', () => {
  const { c, avisos } = prepara();
  c.esdeveniment({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm test' } });
  c.esdeveniment({ ...base, hook_event_name: 'Notification', notification_type: 'permission_prompt' });
  assert.equal(avisos[0].tipus, 'espera');
  assert.equal(avisos[0].text, 'Executant una ordre\nnpm test');
});

test('una eina que ja ha acabat no surt com a motiu de l’espera', () => {
  const { c, avisos } = prepara();
  const eina = { tool_name: 'Bash', tool_input: { command: 'npm test' } };
  c.esdeveniment({ ...base, hook_event_name: 'PreToolUse', ...eina });
  c.esdeveniment({ ...base, hook_event_name: 'PostToolUse', ...eina });
  c.esdeveniment({ ...base, hook_event_name: 'Notification', notification_type: 'elicitation_dialog' });
  assert.equal(avisos[0].text, '');
});

test('les preguntes de Claude es llegeixen senceres', () => {
  const d = descriuEina('AskUserQuestion', { questions: [{ question: 'Quin color?', options: [{ label: 'Blau' }, { label: 'Verd' }] }] });
  assert.equal(d.detall, 'Quin color?\n• Blau\n• Verd');
  assert.equal(descriuEina('AskUserQuestion', {}).detall, '');
});

test('un missatge molt llarg es talla', () => {
  assert.ok(textAvis('a '.repeat(3000)).length <= 2000);
});
