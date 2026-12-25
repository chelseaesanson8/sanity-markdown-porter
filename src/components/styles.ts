/**
 * The Markdown Porter palette, scoped to the tool. Layout and behaviour come from @sanity/ui; this
 * recolours it and styles the few parts @sanity/ui has no component for.
 */
export const styles = `
.mdp {
  --mdp-cream: #f5f2ee;
  --mdp-paper: #fdfcfa;
  --mdp-forest: #1e3d2f;
  --mdp-forest-hover: #2b5342;
  --mdp-sage: #dde5da;
  --mdp-sage-line: #b9c7b6;
  --mdp-line: #ddd6cb;
  --mdp-ink: #1f2a24;
  --mdp-muted: #59645c;
  --mdp-amber: #fbecc8;
  --mdp-amber-line: #e2b04a;
  --mdp-amber-ink: #6f4400;
  --mdp-red: #f8e2dc;
  --mdp-red-line: #d39a8b;
  --mdp-red-ink: #85291a;
  --mdp-serif: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif;
  height: 100%;
  overflow: auto;
}
.mdp-page { max-width: 1080px; margin: 0 auto; padding: 32px 20px 48px; }
.mdp-page[data-step='upload'] { max-width: 720px; }

.mdp .mdp-modal {
  --card-bg-color: var(--mdp-cream);
  --card-fg-color: var(--mdp-ink);
  --card-muted-fg-color: var(--mdp-muted);
  --card-border-color: var(--mdp-line);
  --card-icon-color: var(--mdp-forest);
  --card-focus-ring-color: var(--mdp-forest);
  background: var(--mdp-cream);
  color: var(--mdp-ink);
  border-radius: 14px;
  box-shadow: 0 0 0 1px rgba(30, 61, 47, 0.14), 0 24px 60px -20px rgba(0, 0, 0, 0.55);
  overflow: clip;
}
.mdp-head { padding: 26px 32px 0; }
.mdp-content { padding: 6px 32px 28px; }
.mdp-foot {
  display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
  position: sticky; bottom: 0; z-index: 2;
  padding: 16px 32px; background: var(--mdp-cream); border-top: 1px solid var(--mdp-line);
}
.mdp-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-left: auto; }

.mdp h1, .mdp h2, .mdp h3 { font-family: var(--mdp-serif); font-weight: 600; margin: 0; color: var(--mdp-forest); text-wrap: balance; }
.mdp h1 { font-size: 30px; line-height: 1.2; letter-spacing: -0.01em; }
.mdp h1:focus { outline: none; }
.mdp h2 { font-size: 19px; line-height: 1.3; }
.mdp p { margin: 0; }
.mdp-lede { font: 15px/1.5 Inter, system-ui, sans-serif; color: var(--mdp-muted); padding-top: 8px; max-width: 62ch; text-wrap: pretty; }
.mdp-small { font: 13px/1.5 Inter, system-ui, sans-serif; color: var(--mdp-muted); }

/* Steps */
.mdp-steps { display: flex; list-style: none; margin: 0 0 26px; padding: 0; gap: 8px; }
.mdp-steps li {
  flex: 1; display: flex; align-items: center; gap: 8px; padding-top: 10px;
  border-top: 3px solid var(--mdp-line); font: 500 13px/1.3 Inter, system-ui, sans-serif; color: var(--mdp-muted);
}
.mdp-steps li[data-state='done'] { border-color: var(--mdp-sage-line); color: var(--mdp-forest); }
.mdp-steps li[data-state='current'] { border-color: var(--mdp-forest); color: var(--mdp-forest); font-weight: 650; }

/* Buttons */
.mdp .mdp-button {
  --card-bg-color: transparent; --card-fg-color: var(--mdp-forest); --card-icon-color: var(--mdp-forest);
  --card-border-color: var(--mdp-sage-line);
  background: transparent; box-shadow: inset 0 0 0 1px var(--mdp-sage-line); border-radius: 7px; cursor: pointer;
}
.mdp .mdp-button:hover:not(:disabled) { --card-bg-color: var(--mdp-sage); background: var(--mdp-sage); }
.mdp .mdp-button[data-primary='true'] {
  --card-bg-color: var(--mdp-forest); --card-fg-color: #fff; --card-icon-color: #fff;
  background: var(--mdp-forest); box-shadow: none;
}
.mdp .mdp-button[data-primary='true']:hover:not(:disabled) { --card-bg-color: var(--mdp-forest-hover); background: var(--mdp-forest-hover); }
.mdp .mdp-button:disabled { opacity: 0.45; cursor: not-allowed; }
.mdp .mdp-button:focus-visible, .mdp-drop:focus-within, .mdp-field:focus-visible, .mdp a:focus-visible {
  outline: 2px solid var(--mdp-forest); outline-offset: 2px;
}

.mdp-link-button { display: inline-block; padding: 11px 16px; border-radius: 7px; background: var(--mdp-forest); color: #fff; font: 600 13px/1.2 Inter, system-ui, sans-serif; text-decoration: none; }
.mdp-link-button:hover { background: var(--mdp-forest-hover); }

/* Upload */
.mdp-drop {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center;
  min-height: 270px; padding: 28px; border: 1.5px dashed var(--mdp-sage-line); border-radius: 12px; background: var(--mdp-paper);
  transition: background-color 120ms, border-color 120ms;
}
.mdp-drop[data-over='true'] { background: var(--mdp-sage); border-color: var(--mdp-forest); }
.mdp-drop svg { font-size: 62px; color: var(--mdp-forest); }
.mdp-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* Messages */
.mdp-note { display: flex; gap: 10px; padding: 12px 14px; border-radius: 9px; border: 1px solid var(--mdp-line); background: var(--mdp-paper); font: 14px/1.5 Inter, system-ui, sans-serif; }
.mdp-note > svg { flex: none; font-size: 21px; }
.mdp-note[data-tone='error'] { background: var(--mdp-red); border-color: var(--mdp-red-line); color: var(--mdp-red-ink); }
.mdp-note[data-tone='review'] { background: var(--mdp-amber); border-color: var(--mdp-amber-line); color: var(--mdp-amber-ink); }
.mdp-note[data-tone='good'] { background: var(--mdp-sage); border-color: var(--mdp-sage-line); color: var(--mdp-forest); }
.mdp-note strong { font-weight: 650; }
.mdp-note pre { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.5 ui-monospace, Menlo, monospace; }
.mdp-note ul { margin: 4px 0 0; padding-left: 18px; }
.mdp-note li { overflow-wrap: anywhere; }

/* Preview */
.mdp-split { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 22px; align-items: start; }
.mdp-split[data-wide='left'] { grid-template-columns: minmax(0, 1fr) minmax(250px, 330px); }
.mdp-panel { background: var(--mdp-paper); border: 1px solid var(--mdp-line); border-radius: 11px; padding: 20px 22px; min-width: 0; }
.mdp-facts { margin: 0; font: 14px/1.5 Inter, system-ui, sans-serif; }
.mdp-facts div { padding: 10px 0; border-bottom: 1px solid var(--mdp-line); }
.mdp-facts div:last-child { border-bottom: 0; padding-bottom: 0; }
.mdp-facts dt { font-size: 12.5px; color: var(--mdp-muted); }
.mdp-facts dd { margin: 2px 0 0; overflow-wrap: anywhere; }
.mdp-scroll { max-height: 56vh; overflow: auto; }

.mdp-body { font: 16px/1.65 var(--mdp-serif); color: var(--mdp-ink); overflow-wrap: anywhere; }
.mdp-body > * + * { margin-top: 0.85em; }
.mdp-body strong { font-weight: 700; }
.mdp-body em { font-style: italic; }
.mdp-body h1, .mdp-body h2, .mdp-body h3, .mdp-body h4, .mdp-body h5, .mdp-body h6 { font-family: var(--mdp-serif); color: var(--mdp-forest); line-height: 1.3; font-weight: 600; margin-bottom: 0; }
.mdp .mdp-body > * + :is(h1, h2, h3, h4, h5, h6) { margin-top: 1.35em; }
.mdp-body h1 { font-size: 26px; } .mdp-body h2 { font-size: 21px; } .mdp-body h3 { font-size: 18px; }
.mdp-body h4, .mdp-body h5, .mdp-body h6 { font-size: 16px; }
.mdp-body p, .mdp-body li, .mdp-body blockquote { white-space: pre-line; }
.mdp-body ul, .mdp-body ol { margin-bottom: 0; padding-left: 24px; }
.mdp-body li > ul, .mdp-body li > ol { margin-top: 0; }
.mdp-body blockquote { margin: 0.85em 0 0; padding: 2px 0 2px 16px; border-left: 3px solid var(--mdp-sage-line); color: var(--mdp-muted); }
.mdp-body pre { margin-bottom: 0; padding: 14px 16px; border-radius: 8px; overflow-x: auto; background: var(--mdp-forest); color: #eef3ec; font: 13px/1.55 ui-monospace, Menlo, monospace; }
.mdp-body code:not(pre code) { padding: 1px 5px; border-radius: 4px; background: var(--mdp-sage); font: 0.86em ui-monospace, Menlo, monospace; }
.mdp-body a { color: var(--mdp-forest); text-underline-offset: 2px; }
.mdp-body figure { margin: 0.85em 0 0; }
.mdp-body figure img { display: block; max-width: 100%; max-height: 380px; border-radius: 8px; }
.mdp-body figcaption { padding-top: 5px; font: 13px/1.4 Inter, system-ui, sans-serif; color: var(--mdp-muted); }
.mdp-body hr { border: 0; border-top: 1px solid var(--mdp-sage-line); margin: 1.6em 0; }
.mdp-body table { border-collapse: collapse; font: 14px/1.4 Inter, system-ui, sans-serif; display: block; overflow-x: auto; }
.mdp-body td, .mdp-body th { border: 1px solid var(--mdp-line); padding: 7px 11px; text-align: left; vertical-align: top; }
.mdp-body th { background: var(--mdp-sage); color: var(--mdp-forest); }
.mdp-missing { display: inline-flex; align-items: center; gap: 8px; padding: 10px 14px; border: 1px dashed var(--mdp-amber-line); border-radius: 8px; background: var(--mdp-amber); color: var(--mdp-amber-ink); font: 13px/1.4 Inter, system-ui, sans-serif; }
.mdp-missing svg { font-size: 19px; flex: none; }

/* Mapping */
.mdp-type { display: grid; grid-template-columns: minmax(0, 300px) 1fr; gap: 6px 18px; align-items: center; }
.mdp-type label { grid-column: 1 / -1; }
.mdp-label { font: 600 13px/1.4 Inter, system-ui, sans-serif; color: var(--mdp-ink); }
.mdp-table { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--mdp-paper); border: 1px solid var(--mdp-line); border-radius: 11px; overflow: clip; font: 14px/1.45 Inter, system-ui, sans-serif; }
.mdp-table th { text-align: left; font-weight: 600; font-size: 13px; color: var(--mdp-forest); }
.mdp-table thead th { background: var(--mdp-sage); padding: 11px 14px; }
.mdp-table td, .mdp-table tbody th { padding: 12px 14px; vertical-align: top; border-top: 1px solid var(--mdp-line); }
.mdp-table tbody:first-of-type tr:first-child > * { border-top: 0; }
.mdp-table tbody th { width: 21%; overflow-wrap: anywhere; font-size: 14px; color: var(--mdp-ink); line-height: 34px; }
.mdp-table tbody th small { display: block; font-size: 12.5px; font-weight: 400; line-height: 1.4; color: var(--mdp-muted); margin-top: -4px; }
.mdp-table td:nth-child(3) { width: 25%; }
.mdp-table td:nth-child(4) { width: 118px; }
.mdp-table tr { transition: background-color 160ms; }
.mdp-table tr[data-review='true'] > * { background: #fdf5e0; }
.mdp-table tr[data-status='ignored'] > * { background: #f1ede6; }
.mdp-table tr[data-status='ignored'] th, .mdp-table tr[data-status='ignored'] .mdp-field { color: var(--mdp-muted); }
.mdp-field {
  width: 100%; box-sizing: border-box; min-height: 34px; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--mdp-line);
  background: #fff; color: var(--mdp-ink); font: 14px/1.4 Inter, system-ui, sans-serif;
}
textarea.mdp-field { resize: vertical; max-height: 130px; }
@supports (field-sizing: content) { textarea.mdp-field { field-sizing: content; resize: none; } }
select.mdp-field { cursor: pointer; }
.mdp-field:hover { border-color: var(--mdp-sage-line); }
.mdp-field[aria-invalid='true'] { border-color: var(--mdp-amber-line); }
.mdp-problem { padding-top: 6px; font-size: 13px; color: var(--mdp-amber-ink); overflow-wrap: anywhere; }
.mdp-hint { padding-top: 6px; font-size: 13px; color: var(--mdp-muted); }
.mdp-static { line-height: 34px; color: var(--mdp-ink); overflow-wrap: anywhere; }
.mdp-status { display: inline-flex; align-items: center; gap: 5px; margin-top: 5px; padding: 3px 9px 3px 7px; border-radius: 20px; font: 600 12.5px/1.4 Inter, system-ui, sans-serif; white-space: nowrap; background: var(--mdp-sage); color: var(--mdp-forest); }
.mdp-status svg { font-size: 16px; }
.mdp-status[data-tone='review'] { background: var(--mdp-amber); color: var(--mdp-amber-ink); }
.mdp-status[data-tone='ignored'] { background: #e4ded4; color: #4f554f; }
.mdp-image { display: flex; gap: 12px; align-items: flex-start; }
.mdp-image img, .mdp-thumb { flex: none; width: 72px; height: 54px; object-fit: cover; border-radius: 6px; border: 1px solid var(--mdp-line); background: var(--mdp-sage); }
.mdp-thumb { display: grid; place-items: center; box-sizing: border-box; font-size: 23px; color: var(--mdp-forest); }
.mdp-image-actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 7px; }
.mdp-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }

.mdp-doc-title { font: 600 32px/1.2 var(--mdp-serif); color: var(--mdp-forest); overflow-wrap: anywhere; }
.mdp-hero { display: block; width: 100%; max-height: 270px; object-fit: cover; border-radius: 9px; }
.mdp-stack { display: grid; gap: 18px; min-width: 0; }
.mdp-stack[data-gap='small'] { gap: 10px; }
.mdp-done { display: grid; justify-items: center; gap: 14px; text-align: center; padding: 42px 20px 46px; }
.mdp-done-mark { display: grid; place-items: center; width: 62px; height: 62px; border-radius: 50%; background: var(--mdp-forest); color: #fff; font-size: 38px; }

@media (max-width: 800px) {
  .mdp-page { padding: 12px 10px 24px; }
  .mdp-head { padding: 18px 18px 0; } .mdp-content { padding: 18px; } .mdp-foot { padding: 12px 18px; }
  .mdp h1 { font-size: 24px; }
  .mdp-split, .mdp-split[data-wide='left'], .mdp-type { grid-template-columns: minmax(0, 1fr); }
  .mdp-table, .mdp-table tbody, .mdp-table tr { display: block; }
  .mdp-table thead { display: none; }
  .mdp-table tr { border-top: 1px solid var(--mdp-line); }
  .mdp-table tbody:first-of-type tr:first-child { border-top: 0; }
  .mdp-table td, .mdp-table tbody th, .mdp-table td:nth-child(n) { display: block; width: auto; border: 0; padding: 8px 14px; line-height: 1.45; }
  .mdp-table tbody th small { margin-top: 0; }
}
@media (prefers-reduced-motion: reduce) { .mdp * { transition: none !important; } }
`
