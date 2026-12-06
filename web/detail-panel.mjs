import { writeAttribute, writeText } from './language-ui.mjs';

let serial = 0;
export function detailPanel(label, ...children) {
  const wrapper = document.createElement('div');
  wrapper.className = 'detail-launch';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'quiet-action';
  trigger.setAttribute('aria-haspopup', 'dialog');
  writeText(trigger, label);
  const dialog = document.createElement('dialog');
  dialog.className = 'tool-dialog';
  const head = document.createElement('div');
  head.className = 'dialog-head';
  const title = document.createElement('h2');
  title.id = 'detail-title-' + ++serial;
  writeText(title, label);
  dialog.setAttribute('aria-labelledby', title.id);
  const close = document.createElement('button');
  close.type = 'button';
  close.dataset.close = '';
  close.textContent = '×';
  writeAttribute(close, 'aria-label', '关闭窗口');
  head.append(title, close);
  dialog.append(head, ...children);
  trigger.onclick = () => dialog.showModal();
  wrapper.append(trigger, dialog);
  return wrapper;
}
