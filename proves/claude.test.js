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

test('l’avís diu quina sessió és i si ha acabat o espera, i prou', () => {
  const { c, avisos } = prepara();
  c.esdeveniment({ ...base, hook_event_name: 'Notification', notification_type: 'permission_prompt' });
  c.esdeveniment({ ...base, hook_event_name: 'Stop', last_assistant_message: '**Fet.**' });
  const igual = { sessio: 's1', projecte: 'nutri', cwd: '/feina/nutri' };
  assert.deepEqual(avisos, [{ tipus: 'espera', ...igual }, { tipus: 'acabat', ...igual }]);
  assert.equal(c.estat().sessions[0].resum, 'Fet.');
  c.posaNom('s1', 'Nutrició');
  assert.equal(c.estat().sessions[0].nom, 'Nutrició');
});

test('les preguntes de Claude es llegeixen senceres', () => {
  const d = descriuEina('AskUserQuestion', { questions: [{ question: 'Quin color?', options: [{ label: 'Blau' }, { label: 'Verd' }] }] });
  assert.equal(d.detall, 'Quin color?\n• Blau\n• Verd');
  assert.equal(descriuEina('AskUserQuestion', {}).detall, '');
});

test('un missatge molt llarg es talla', () => {
  assert.ok(textAvis('a '.repeat(3000)).length <= 2000);
});
