import { writeAttribute, writeText } from './language-ui.mjs';

export function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) writeText(node, value);
  if (className) node.className = className;
  return node;
}

export function copyControl(label, getText) {
  const group = element('div', null, 'copy-control');
  const button = element('button', label, 'quiet-action');
  button.type = 'button';
  const status = element('span', null, 'feedback');
  status.setAttribute('role', 'status');
  const fallback = element('textarea');
  fallback.readOnly = true;
  fallback.hidden = true;
  writeAttribute(fallback, 'aria-label', label);
  button.onclick = async () => {
    const value = getText();
    try {
      await navigator.clipboard.writeText(value);
      fallback.hidden = true;
      writeText(status, '已复制');
    } catch {
      fallback.value = value;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      writeText(status, '已选中文本，可手动复制');
    }
  };
  group.append(button, status, fallback);
  return group;
}

export function taskSummary(task, ...controls) {
  const row = element('div', null, 'task-summary');
  const text = element('div');
  text.append(actionLine('处理', task.title), actionLine('验收', task.goal));
  row.append(text);
  if (controls.length) {
    const actions = element('div', null, 'task-actions');
    actions.append(...controls);
    row.append(actions);
  }
  return row;
}

export function actionLine(label, value) {
  const row = element('p', null, 'migration-step-meta');
  row.append(element('strong', label), ' ', element('span', value));
  return row;
}
