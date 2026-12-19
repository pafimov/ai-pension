export const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  );
export function renderer(link, renderDiagram) {
  function render(node, section, options = {}) {
    const inner = () =>
      (node.children ?? []).map((child) => render(child, section, options)).join('');
    switch (node.type) {
      case 'heading': {
        const depth = options.depth ?? node.depth;
        return `<h${depth} id="${section}--${escape(node.anchor)}">${inner()}</h${depth}>\n`;
      }
      case 'text':
        return escape(node.value).replace(/\n/g, ' ');
      case 'paragraph':
        return `<p>${inner()}</p>\n`;
      case 'emphasis':
        return '<em>' + inner() + '</em>';
      case 'break':
        return '<br>';
      case 'strong':
        return `<strong>${inner()}</strong>`;
      case 'link': {
        const href = link(node.url, section);
        const newTab = href.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${escape(href)}"${newTab}>${inner()}</a>`;
      }
      case 'blockquote':
        return `<blockquote>${inner()}</blockquote>\n`;
      case 'inlineCode':
        return `<code>${escape(node.value)}</code>`;
      case 'code':
        return node.lang === 'mermaid'
          ? renderDiagram(node)
          : `<pre><code>${escape(node.value)}</code></pre>\n`;
      case 'table': {
        const [header, ...rows] = node.children;
        return `<div class="tabular" tabindex="0"><table><thead>${render(header, section, { header: true })}</thead><tbody>${rows.map((row) => render(row, section)).join('')}</tbody></table></div>\n`;
      }
      case 'tableRow':
        return `<tr>${inner()}</tr>\n`;
      case 'tableCell': {
        const tag = options.header ? 'th' : 'td';
        return `<${tag}>${inner()}</${tag}>\n`;
      }
      case 'list': {
        const tag = node.ordered ? 'ol' : 'ul';
        const start = node.ordered && node.start !== 1 ? ` start="${node.start}"` : '';
        return `<${tag}${start}>${inner()}</${tag}>\n`;
      }
      case 'listItem':
        return `<li>${node.checked == null ? '' : `<input type="checkbox" disabled aria-label="Готово"${node.checked ? ' checked' : ''}> `}${inner()}</li>\n`;
      default:
        throw new Error(`${section}: unsupported Markdown node ${node.type}`);
    }
  }

  return render;
}
