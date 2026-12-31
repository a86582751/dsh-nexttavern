// Generated from runtime/alpha3/src/ui/roleplay-ui-styles.ts; edit the TypeScript source.
// Default roleplay chrome; author-scoped styles remain in their own renderers.
export const ROLEPLAY_UI_CSS = `
/* Orca's expanded stage decoration belongs to New Session but extends across
   the Tavern entry. Only the real button box should receive its clicks. */
body[data-dsh-orca-link] [data-slot="sidebar"] > :first-child > button:not([data-dsh-part="sidebar-entry"])::before,
body[data-dsh-orca-link] [data-slot="sidebar"] > :first-child > button:not([data-dsh-part="sidebar-entry"])::after {
  pointer-events: none !important;
}
.dsh-rp-actions { display: inline-flex; gap: 6px; align-items: center; }
.dsh-rp-btn {
  font: inherit; font-size: 11px; line-height: 20px; padding: 1px 7px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  background: var(--dsw-alias-bg-layer-2, transparent); color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer; white-space: nowrap;
}
.dsh-rp-btn:hover { border-color: var(--dsw-alias-brand-primary, #4c7dff); color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-btn.dsh-rp-on { border-color: var(--dsw-alias-brand-primary, #4c7dff); color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-btn:disabled { opacity: .45; cursor: default; }
.dsh-rp-icon-btn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; padding: 0; border: none; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary, #999); cursor: pointer;
}
.dsh-rp-icon-btn:hover { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.12)); color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-icon-btn:disabled { opacity: .35; cursor: default; }
.dsh-rp-icon-btn:disabled:hover { background: transparent; color: var(--dsw-alias-label-secondary, #999); }
.dsh-rp-pager { font-size: 11px; color: var(--dsw-alias-label-secondary, #999); margin: 0 2px; }
.dsh-rp-deleted { font-size: 11px; color: var(--dsw-alias-label-tertiary, #999); padding: 0 5px; }
.dsh-rp-edit-backdrop {
  position: fixed; inset: 0; z-index: 12000; display: flex; align-items: center; justify-content: center;
  margin: 0; border: 0; box-sizing: border-box; width: 100%; height: 100%; max-width: none; max-height: none;
  padding: 18px; background: rgba(18, 16, 20, .28); backdrop-filter: blur(3px);
}
.dsh-rp-edit-backdrop:not([open]) { display: none; }
.dsh-rp-edit-backdrop::backdrop { background: transparent; }
.dsh-rp-edit-card {
  width: min(720px, 94vw); max-height: min(680px, 86vh); display: flex; flex-direction: column; gap: 12px;
  overflow-y: auto;
  padding: 18px; border-radius: 14px; border: 1px solid rgba(255,255,255,.42);
  background: var(--dsw-alias-bg-layer-1, #fffaf6); color: var(--dsw-alias-label-primary, #413a3d);
  box-shadow: 0 24px 70px rgba(37,27,33,.28), inset 0 1px 0 rgba(255,255,255,.8);
}
.dsh-rp-edit-title { font-size: 14px; font-weight: 650; }
.dsh-rp-edit-state-mode { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; }
.dsh-rp-edit-state-mode select {
  max-width: 100%; min-height: 44px; padding: 6px; border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, #fff); color: inherit; font: inherit;
}
.dsh-rp-edit-state-note {
  flex-basis: 100%; margin: 0; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #666);
}
.dsh-rp-edit-textarea {
  width: 100%; min-height: 220px; max-height: 56vh; resize: vertical; box-sizing: border-box;
  padding: 12px 14px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28));
  background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,.6)); color: inherit; font: inherit; line-height: 1.6;
}
.dsh-rp-edit-buttons { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.dsh-rp-edit-hint { margin-right: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary, #999); }
.dsh-rp-edit-action {
  flex-shrink: 0; white-space: nowrap; min-height: 44px; padding: 5px 14px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3)); background: transparent; color: inherit; cursor: pointer;
}
@media (max-height: 600px) {
  .dsh-rp-edit-textarea { min-height: 100px; }
}
.dsh-rp-edit-action[data-primary="true"] { color: #fff; border-color: #8d6f7d; background: linear-gradient(135deg, #b98c7b, #8d7186); }
.dsh-rp-toast {
  position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); z-index: 9000;
  background: var(--dsw-alias-bg-overlay, #222); color: var(--dsw-alias-label-primary, #eee);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.4));
  border-radius: 8px; padding: 6px 14px; font-size: 12px; max-width: 70vw;
  box-shadow: 0 4px 16px rgba(0,0,0,.35); pointer-events: none;
}
.dsh-rp-dialog .dsh-rp-toast { position: absolute; bottom: 16px; z-index: 2; }
.dsh-rp-confirm-dialog { width: min(420px, calc(100vw - 32px)); margin: auto; padding: 18px; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35)); border-radius: 12px; color: var(--dsw-alias-label-primary, #413a3d); background: var(--dsw-alias-bg-layer-1, #fffaf6); box-shadow: 0 20px 70px rgba(0,0,0,.35); }
.dsh-rp-confirm-dialog::backdrop { background: rgba(0,0,0,.34); backdrop-filter: blur(2px); }
.dsh-rp-confirm-dialog p { margin: 10px 0 16px; line-height: 1.55; white-space: pre-wrap; }
.dsh-rp-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.dsh-rp-confirm-dialog .dsh-rp-btn { min-height: 30px; padding: 5px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f7f4ee); color: var(--dsw-alias-label-primary, #413a3d); }
.dsh-rp-confirm-dialog .dsh-rp-primary { background: var(--dsw-alias-brand-primary, #3375db); border-color: var(--dsw-alias-brand-primary, #3375db); color: var(--dsw-alias-static-white, #fff); }
/* 侧边栏面板 */
.dsh-rp-panel { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; font-size: 12px; height: 100%; overflow-y: auto; }
.dsh-rp-panel h4 { margin: 4px 0 2px; font-size: 12px; }
.dsh-rp-dialog { position: fixed; inset: 8vh 8vw; z-index: 2147483000; width: auto; max-width: none; height: 84vh; max-height: 84vh; padding: 0; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28)); border-radius: 14px; color: var(--dsw-alias-label-primary, #413a3d); background: var(--dsw-alias-bg-layer-1, #fffaf6); background: rgb(from var(--dsw-alias-bg-layer-1, #fffaf6) r g b / 1); box-shadow: 0 24px 90px rgba(0,0,0,.4); overflow: hidden; display: flex; flex-direction: column; }
.dsh-rp-dialog::backdrop { background: rgba(0,0,0,.34); backdrop-filter: blur(2px); }
.dsh-rp-dialog button, .dsh-rp-dialog input, .dsh-rp-dialog select, .dsh-rp-dialog textarea { font: inherit; color: inherit; }
.dsh-rp-dialog button { appearance: none; }
.dsh-rp-dialog input, .dsh-rp-dialog select, .dsh-rp-dialog textarea { background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,.78)); background: rgb(from var(--dsw-alias-bg-layer-2, #f7f4ee) r g b / 1); color: var(--dsw-alias-label-primary, #413a3d); }
.dsh-rp-dialog .dsh-rp-btn { appearance: none; min-height: 30px; padding: 5px 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35)); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f7f4ee); background: rgb(from var(--dsw-alias-bg-layer-2, #f7f4ee) r g b / 1); color: var(--dsw-alias-label-primary, #413a3d); font: inherit; line-height: 1.25; cursor: pointer; transition: background-color .15s ease, border-color .15s ease, box-shadow .15s ease; }
.dsh-rp-dialog .dsh-rp-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l1, rgba(101,86,94,.5)); background: var(--dsw-alias-bg-layer-3, #eee8e2); color: var(--dsw-alias-label-primary, #413a3d); }
.dsh-rp-dialog :is(.dsh-rp-btn, input, select, textarea, summary):focus-visible { outline: 2px solid var(--dsh-rp-dialog-focus); outline-offset: 2px; }
.dsh-rp-dialog .dsh-rp-btn:disabled { cursor: not-allowed; opacity: .55; }
.dsh-rp-dialog-head, .dsh-rp-dialog-tabs { flex: 0 0 auto; }
.dsh-rp-dialog-head { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2)); }
.dsh-rp-dialog-head strong { flex: 1; }
.dsh-rp-dialog-tabs { display: grid; gap: 7px; padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.16)); }
.dsh-rp-dialog-tab-row { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
.dsh-rp-dialog-tab-divider { height: 1px; background: var(--dsw-alias-border-l2, rgba(128,128,128,.16)); }
.dsh-rp-dialog > .dsh-rp-panel { flex: 1 1 auto; min-height: 0; height: auto; overflow-y: auto; padding: 14px 16px 24px; }
.dsh-rp-dialog .dsh-rp-panel > * { flex-shrink: 0; }
.dsh-rp-dialog, .dsh-rp-dialog * { box-sizing: border-box; }
.dsh-rp-dialog { --dsh-rp-dialog-accent: #2866c5; --dsh-rp-dialog-focus: #588be1; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.dsh-rp-dialog .dsh-rp-section-title { font-size: 17px; font-weight: 650; margin: 4px 0 2px; }
.dsh-rp-telemetry { gap: 18px; }
.dsh-rp-dialog .dsh-rp-filters { display:flex; align-items:flex-end; flex-wrap:wrap; gap:12px; }
.dsh-rp-dialog .dsh-rp-filter { display:flex; flex-direction:column; gap:5px; font-size:12px; }
.dsh-rp-dialog .dsh-rp-filter select { max-width:260px; }
.dsh-rp-dialog .dsh-rp-metrics { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:12px; }
.dsh-rp-dialog .dsh-rp-metric, .dsh-rp-stat-chart, .dsh-rp-price-details { border:1px solid var(--dsw-alias-border-l2,#dedede); border-radius:12px; padding:16px; background:var(--dsw-alias-bg-layer-2,#fff); }
.dsh-rp-dialog .dsh-rp-metric { display:flex; flex-direction:column; gap:9px; min-width:0; }
.dsh-rp-dialog .dsh-rp-metric > span, .dsh-rp-metric small { opacity:.72; font-size:12px; }
.dsh-rp-dialog .dsh-rp-metric strong { font-size:24px; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.dsh-rp-dialog .dsh-rp-stat-chart svg { display:block; width:100%; max-height:300px; min-height:160px; }
.dsh-rp-dialog .dsh-rp-chart-legend { display:flex; justify-content:center; gap:18px; flex-wrap:wrap; font-size:12px; }
.dsh-rp-dialog .dsh-rp-table-wrap { width:100%; overflow:auto; border:1px solid var(--dsw-alias-border-l2,#dedede); border-radius:10px; }
.dsh-rp-dialog .dsh-rp-table small { display:block; }
.dsh-rp-dialog .dsh-rp-table { width:100%; border-collapse:collapse; font-size:12px; font-variant-numeric:tabular-nums; }
.dsh-rp-dialog .dsh-rp-table th { background:var(--dsw-alias-bg-layer-2,#f8f9fb); text-align:left; font-weight:550; white-space:nowrap; }
.dsh-rp-dialog .dsh-rp-table th, .dsh-rp-table td { padding:12px 14px; border-bottom:1px solid var(--dsw-alias-border-l2,#e4e4e4); vertical-align:top; }
.dsh-rp-dialog .dsh-rp-table td { min-width:65px; overflow-wrap:anywhere; }
.dsh-rp-dialog .dsh-rp-table input { width:92px; min-width:72px; }
.dsh-rp-dialog .dsh-rp-status-badge { display:inline-block; padding:3px 8px; border-radius:20px; white-space:nowrap; background:rgba(100,120,145,.12); }
.dsh-rp-dialog .dsh-rp-state-completed { color:#16805b; background:rgba(20,168,123,.12); }
.dsh-rp-dialog .dsh-rp-state-failed, .dsh-rp-state-truncated { color:#bf4e48; background:rgba(190,78,72,.12); }
.dsh-rp-dialog .dsh-rp-pricing { display:flex; flex-direction:column; gap:14px; padding-top:12px; }
.dsh-rp-dialog .dsh-rp-price-details summary { cursor:pointer; font-weight:600; }
.dsh-rp-dialog .dsh-rp-empty { padding:32px 16px; text-align:center; opacity:.65; }
.dsh-rp-dialog .dsh-rp-panel { font-size:13px; line-height:1.6; }
.dsh-rp-dialog .dsh-rp-btn { border-radius:8px !important; font-size:13px !important; min-height:34px; padding:6px 12px !important; text-decoration:none; }
.dsh-rp-dialog :is(input, select, textarea) { border-radius:8px !important; padding:7px 10px !important; font-size:13px !important; line-height:1.5; min-height:34px; border:1px solid var(--dsw-alias-border-l2,#d8dee8); }
.dsh-rp-dialog :is(input[type=checkbox], input[type=radio]) { min-height:0; padding:0 !important; }
body[data-dsh-orca-link] .dsh-rp-dialog .dsh-rp-btn { border-radius:8px !important; }
body[data-dsh-orca-link] .dsh-rp-dialog :is(input, select, textarea) { border-radius:8px !important; }
.dsh-rp-dialog .dsh-rp-dialog-tabs { gap:6px; padding:10px 12px; }
.dsh-rp-dialog .dsh-rp-dialog-tabs .dsh-rp-btn { border-color:transparent; background:transparent; }
.dsh-rp-dialog .dsh-rp-usage-tabs { display:flex; flex-wrap:nowrap; gap:6px; max-width:100%; overflow-x:auto; padding:2px 0; }
.dsh-rp-dialog .dsh-rp-usage-tabs .dsh-rp-btn { flex:0 0 auto; border-color:transparent; background:transparent; }
.dsh-rp-dialog .dsh-rp-btn:is(.dsh-rp-primary, [aria-selected=true]):not(:disabled),
.dsh-rp-dialog .dsh-rp-subtabs .dsh-rp-btn[aria-pressed=true]:not(:disabled) { background:var(--dsh-rp-dialog-accent); border-color:var(--dsh-rp-dialog-accent); color:#fff; }
.dsh-rp-dialog fieldset.dsh-rp-pricing { border:0; margin:0; padding:12px 0 0; min-width:0; }
.dsh-rp-dialog .dsh-rp-scan-progress { padding:10px 12px; border-radius:8px; color:#315c92; background:rgba(51,117,219,.09); }
.dsh-rp-import-feedback { display: grid; justify-items: start; gap: 7px; min-width: 0; overflow-wrap: anywhere; }
.dsh-rp-item > .dsh-rp-import-feedback { margin-block: 8px; }
.dsh-rp-dialog .dsh-rp-btn[aria-disabled=true] { opacity: .55; cursor: wait; }
.dsh-rp-import-progress {
  appearance: none; display: block; width: min(230px, 100%); height: 5px; border: 0; border-radius: 5px;
  background: linear-gradient(var(--dsh-rp-dialog-accent, var(--dsw-alias-brand-primary, #2866c5)),
    var(--dsh-rp-dialog-accent, var(--dsw-alias-brand-primary, #2866c5))) no-repeat 0 / 40% 100%,
    var(--dsw-alias-border-l2, rgba(128,128,128,.25));
  animation: dsh-rp-import-progress 1.45s ease-in-out infinite alternate;
}
.dsh-rp-import-progress::-webkit-progress-bar { background: transparent; }
@keyframes dsh-rp-import-progress { to { background-position: 100% 0; } }
@media (prefers-reduced-motion: reduce) { .dsh-rp-import-progress { animation: none; } }
.dsh-rp-dialog .dsh-rp-pricing { display:grid; gap:14px; min-width:0; }
.dsh-rp-dialog .dsh-rp-pricing-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr)); gap:12px; }
.dsh-rp-dialog .dsh-rp-pricing-card { display:grid; gap:9px; min-width:0; padding:14px; border:1px solid var(--dsw-alias-border-l2,#d8dee8); border-radius:12px; background:var(--dsw-alias-bg-layer-2,#fff); }
.dsh-rp-dialog .dsh-rp-pricing-card h5 { margin:0; font-size:14px; }
.dsh-rp-dialog .dsh-rp-pricing-card label { display:grid; min-width:0; gap:4px; color:var(--dsw-alias-label-secondary,#667); }
.dsh-rp-dialog .dsh-rp-pricing :is(select, input:not([type=checkbox])) { width: 100%; min-width: 0; max-width: 100%; box-sizing: border-box; }
.dsh-rp-dialog .dsh-rp-pricing-list { display:grid; gap:12px; }
.dsh-rp-dialog .dsh-rp-pricing-auto { display:grid; grid-template-columns: minmax(0, 1fr) minmax(90px, 150px); gap:12px; }
.dsh-rp-dialog .dsh-rp-pricing-manual { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr)); gap:9px; }
.dsh-rp-dialog .dsh-rp-pricing-auto > .dsh-rp-muted { grid-column:1 / -1; }
@media (max-width: 600px) { .dsh-rp-dialog .dsh-rp-pricing-auto { grid-template-columns: minmax(0, 1fr); } }
.dsh-rp-dialog .dsh-rp-input, .dsh-rp-dialog .dsh-rp-textarea { border-radius: 8px; border-color: var(--dsw-alias-border-l2, rgba(128,128,128,.35)); padding: 7px 9px; }
.dsh-rp-dialog .dsh-rp-item { border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2)); border-radius: 10px; background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,.45)); box-shadow: 0 1px 2px rgba(56,40,48,.05); }
.dsh-rp-dialog .dsh-rp-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dsh-rp-dialog a.dsh-rp-btn { display: inline-flex; align-items: center; justify-content: center; text-decoration: none; }
@media (max-width: 760px) { .dsh-rp-dialog { inset: 0; width: 100vw; height: 100dvh; max-height: none; border-radius: 0; } .dsh-rp-dialog-tab-row { overflow-x: auto; flex-wrap: nowrap; padding-bottom: 2px; } .dsh-rp-dialog-tab-row .dsh-rp-btn { flex: 0 0 auto; } }
/* The pinned Host Settings panel exposes this semantic shortcut-modal marker
   and direct nav/content structure. Its desktop 188px side navigation leaves
   only 32 CSS px of model content at 320px. Stack this panel alone on mobile;
   keep the title, every navigation action, close action and body scroll. This
   stylesheet is application-mounted, independently of session and skin choice. */
@media (max-width: 760px) {
  body [data-shortcut-modal="settings"] { flex-direction: column; }
  body [data-shortcut-modal="settings"] > nav {
    width: 100%; padding: 8px 12px 0; gap: 4px;
  }
  body [data-shortcut-modal="settings"] > nav > div:first-child { padding: 0; }
  body [data-shortcut-modal="settings"] > nav > div:last-child {
    flex-direction: row; gap: 4px; min-width: 0; overflow-x: auto; overflow-y: hidden;
  }
  body [data-shortcut-modal="settings"] > nav > div:last-child > button { flex: 0 0 auto; }
  body [data-shortcut-modal="settings"] > div { min-height: 0; }
}
.dsh-rp-textarea {
  width: 100%; min-height: 120px; box-sizing: border-box; font: inherit; font-size: 12px; line-height: 1.6;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35)); border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary, inherit);
  padding: 6px 8px; resize: vertical;
}
.dsh-rp-input {
  width: 100%; box-sizing: border-box; font: inherit; font-size: 12px; padding: 4px 8px; margin: 2px 0;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35)); border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary, inherit);
}
.dsh-rp-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.dsh-rp-item { border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3)); border-radius: 8px; padding: 6px 8px; }
.dsh-rp-item-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.dsh-rp-item-title { font-weight: 600; }
.dsh-rp-muted { color: var(--dsw-alias-label-secondary, #999); font-size: 11px; }
.dsh-rp-num { width: 90px; }
.dsh-rp-error { color: var(--dsw-alias-state-error, #e5484d); font-size: 12px; }
/* Preset management has one scrolling surface; imported controls stay in its flow. */
.dsh-rp-dialog > .dsh-rp-management-page { gap: 18px; min-width: 0; padding: 20px clamp(16px, 2vw, 26px) 26px; }
.dsh-rp-management-title { margin: 0; font-size: 21px; line-height: 1.35; font-weight: 650; }
.dsh-rp-management-page .dsh-rp-muted { font-size: 13px; }
.dsh-rp-management-page:focus-visible { outline: 2px solid var(--dsh-rp-dialog-focus); outline-offset: -2px; }
.dsh-rp-management-page ::selection { background: #cfe0ff; color: #14274b; }
.dsh-rp-dialog .dsh-rp-subtabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 9px; border-bottom: 1px solid var(--dsw-alias-border-l2, #d8dee8); }
.dsh-rp-dialog .dsh-rp-subtabs .dsh-rp-btn:where(:not([aria-selected=true], [aria-pressed=true])) { border-color: transparent; background: transparent; }
.dsh-rp-dialog .dsh-rp-management-upload { display: grid; gap: 7px; padding: 13px 15px; border: 1px solid var(--dsw-alias-border-l2, #d8dee8); border-radius: 10px; background: var(--dsw-alias-bg-layer-2, #f8f9fb); }
.dsh-rp-dialog input[type=file] { width: 100%; max-width: 100%; min-width: 0; cursor: pointer; }
.dsh-rp-dialog input[type=file]::file-selector-button { margin-inline-end: 10px; padding: 6px 10px; border: 1px solid var(--dsw-alias-border-l2, #d8dee8); border-radius: 6px; background: var(--dsw-alias-bg-layer-3, #edf1f7); color: var(--dsw-alias-label-primary, #181b22); font: inherit; cursor: inherit; }
.dsh-rp-dialog input[type=file]:disabled { cursor: not-allowed; }
.dsh-rp-dialog input[type=file]:disabled::file-selector-button { opacity: .55; }
.dsh-rp-management-page .dsh-rp-panel { height: auto; padding: 0; overflow: visible; }
.dsh-rp-mvu-fieldset { border: 0; margin: 0; padding: 8px 0 0; min-width: 0; }
.dsh-rp-mvu-fieldset legend { padding: 0; }
.dsh-rp-mvu-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 10px; }
.dsh-rp-dialog .dsh-rp-mvu-option { display: flex; align-items: flex-start; gap: 10px; padding: 12px; cursor: pointer; }
.dsh-rp-dialog .dsh-rp-mvu-option:has(input:checked) { border-color: var(--dsh-rp-dialog-accent); }
.dsh-rp-dialog .dsh-rp-mvu-option:has(input:disabled) { cursor: default; }
.dsh-rp-mvu-option input { margin: 4px 0 0; accent-color: var(--dsh-rp-dialog-accent); }
.dsh-rp-mvu-option .dsh-rp-muted { display: block; }
.dsh-rp-worldbook-library { display: grid; gap: 12px; min-width: 0; }
.dsh-rp-worldbook-library p { margin: 0; }
.dsh-rp-worldbook-library summary { cursor: pointer; }
.dsh-rp-worldbook-books { display: grid; gap: 0; }
.dsh-rp-worldbook-books > div { padding: 6px 0; border-bottom: 1px solid var(--dsw-alias-border-l2, #d8dee8); overflow-wrap: anywhere; }
.dsh-rp-worldbook-bindings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 235px), 1fr)); gap: 10px; }
.dsh-rp-worldbook-binding { display: grid; align-content: start; gap: 6px; min-width: 0; margin: 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2, #d8dee8); border-radius: 10px; overflow-wrap: anywhere; }
.dsh-rp-worldbook-binding legend { padding: 0 4px; }
.dsh-rp-worldbook-binding .dsh-rp-field { display: grid; gap: 4px; }
.dsh-rp-worldbook-binding select { width: 100%; min-width: 0; }
.dsh-rp-worldbook-budget-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 350px), 1fr));
  align-items: start; gap: 14px; max-width: 1100px;
}
.dsh-rp-dialog .dsh-rp-worldbook-budget {
  display: grid; gap: 12px; min-width: 0; padding: 18px clamp(12px, 3vw, 20px); box-sizing: border-box;
}
.dsh-rp-worldbook-budget h4, .dsh-rp-worldbook-budget p { margin: 0; }
.dsh-rp-worldbook-budget h4 { font-size: 16px; }
.dsh-rp-worldbook-budget p { line-height: 1.55; }
.dsh-rp-worldbook-budget-field { display: grid; gap: 6px; width: min(100%, 240px); font-weight: 600; }
.dsh-rp-worldbook-budget-field input { width: 100%; box-sizing: border-box; font-variant-numeric: tabular-nums; }
.dsh-rp-worldbook-budget-metrics {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); gap: 8px; margin: 0;
}
.dsh-rp-worldbook-budget-metric {
  min-width: 0; padding: 10px; border: 1px solid var(--dsw-alias-border-l2, #d8dee8);
  border-radius: 8px; background: var(--dsw-alias-bg-layer-1, transparent);
}
.dsh-rp-worldbook-budget-metric dt { font-weight: 600; overflow-wrap: anywhere; }
.dsh-rp-worldbook-budget-metric dd { display: grid; gap: 2px; margin: 4px 0 0; font-variant-numeric: tabular-nums; }
.dsh-rp-worldbook-budget-metric strong { font-size: 18px; font-weight: 650; }
.dsh-rp-worldbook-budget-metric progress { width: 100%; height: 8px; accent-color: var(--dsh-rp-dialog-accent); }
.dsh-rp-management-page [hidden] { display: none !important; }
.dsh-rp-presets .dsh-rp-preset-lock { margin: 0; padding: 10px 12px; font-size: 13px; border-inline-start: 3px solid var(--dsw-alias-brand-primary, #956b36); background: var(--dsw-alias-bg-layer-2, #fff9ed); }
.dsh-rp-presets [role=tabpanel] { min-width: 0; outline-offset: 2px; }
.dsh-rp-presets .dsh-rp-preset-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.dsh-rp-presets .dsh-rp-preset-heading h3 { margin: 0; font-size: 22px; line-height: 1.35; }
.dsh-rp-presets .dsh-rp-preset-heading h4 { margin: 0; font-size: 17px; line-height: 1.5; }
.dsh-rp-presets .dsh-rp-muted { margin: 4px 0; font-size: 13px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #756650); }
.dsh-rp-presets .dsh-rp-preset-scope { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); max-width: 620px; gap: 12px; }
.dsh-rp-presets :is(.dsh-rp-preset-scope, .dsh-rp-preset-content) > label { display: grid; gap: 6px; min-width: 0; font-weight: 550; }
.dsh-rp-presets label:not(.dsh-rp-row) { display: grid; gap: 6px; min-width: 0; }
.dsh-rp-presets .dsh-rp-community, .dsh-rp-presets .dsh-rp-preset-content { display: flex; flex-direction: column; min-width: 0; gap: 14px; }
.dsh-rp-presets .dsh-rp-community > .dsh-rp-preset-heading { align-items: center; }
.dsh-rp-presets .dsh-rp-preset-import-status { margin: 0; overflow-wrap: anywhere; color: var(--dsw-alias-label-secondary, #756650); }
.dsh-rp-presets .dsh-rp-preset-import-status:empty { display: none; }
.dsh-rp-presets .dsh-rp-preset-empty { margin: 0; padding: 14px 16px; border-inline-start: 3px solid var(--dsw-alias-brand-primary, #956b36); background: var(--dsw-alias-bg-layer-2, #fff9ed); }
.dsh-rp-presets :is(select, input:not([type=checkbox]):not([type=radio]), textarea) { min-width: 0; max-width: 100%; }
.dsh-rp-presets select { width: 100%; text-overflow: ellipsis; }
.dsh-rp-presets fieldset { min-width: 0; margin: 12px 0; padding: 14px 16px; border: 1px solid var(--dsw-alias-border-l2, #d9cbb5); border-radius: 10px; }
.dsh-rp-presets fieldset legend { padding: 0 6px; font-weight: 650; }
.dsh-rp-presets fieldset > :is(label, div) { margin-block: 8px; }
.dsh-rp-presets :is(fieldset, .dsh-rp-preset-prompts) .dsh-rp-btn { margin-block: 4px; margin-inline-end: 6px; }
.dsh-rp-presets .dsh-rp-preset-prompts { display: grid; gap: 8px; }
.dsh-rp-presets .dsh-rp-preset-prompts > details { padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l2, #d9cbb5); border-radius: 8px; }
.dsh-rp-presets summary { cursor: pointer; font-weight: 600; overflow-wrap: anywhere; }
.dsh-rp-presets .dsh-rp-preset-prompts summary { line-height: 1.6; }
.dsh-rp-presets .dsh-rp-preset-prompts details[open] summary { margin-bottom: 12px; }
.dsh-rp-dialog .dsh-rp-presets .dsh-rp-btn { min-height: 40px; white-space: normal; text-align: start; }
.dsh-rp-presets .dsh-rp-error { padding: 12px 14px; border-inline-start: 3px solid currentColor; font-size: 13px; overflow-wrap: anywhere; }
@media (max-width: 600px) { .dsh-rp-presets fieldset { padding: 10px 12px; } .dsh-rp-dialog .dsh-rp-presets .dsh-rp-btn { min-height: 44px; } }
/* 状态栏悬浮窗（仅 roleplay 模式）：可拖动（标题栏）、右下角手柄可缩放 */
/* Import is its own session-scoped workspace; these styles also respect native theme aliases. */
.dsh-rp-card-import { gap: 18px; }
.dsh-rp-card-import-intro { display: flex; align-items: center; gap: 14px; padding: 20px; border-radius: 14px; background: linear-gradient(135deg, rgba(51,117,219,.11), rgba(111,79,159,.07)); }
.dsh-rp-card-import-intro h3 { margin: 0 0 4px; font-size: 19px; line-height: 1.4; }
.dsh-rp-card-import-intro p { margin: 0; color: var(--dsw-alias-label-secondary, #667); }
.dsh-rp-card-import-mark { display: grid; place-items: center; flex: none; width: 46px; height: 54px; border: 1px solid rgba(51,117,219,.25); border-radius: 12px; font-size: 21px; font-weight: 650; color: var(--dsw-alias-brand-primary, #3375db); background: var(--dsw-alias-bg-layer-1, #fff); transform: rotate(-7deg); }
.dsh-rp-card-import-section, .dsh-rp-card-upload { display: grid; gap: 12px; min-width: 0; margin: 0; padding: 18px; border: 1px solid var(--dsw-alias-border-l2, #d8dee8); border-radius: 14px; background: var(--dsw-alias-bg-layer-2, #fff); }
.dsh-rp-card-import-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; font-weight: 650; font-size: 15px; }
.dsh-rp-card-import-heading small { color: var(--dsw-alias-label-secondary, #667); font-size: 12px; font-weight: 400; }
.dsh-rp-card-file { display: grid; gap: 8px; }
.dsh-rp-dialog .dsh-rp-card-file input { width: 100%; min-width: 0; padding: 12px !important; border-style: dashed; background: var(--dsw-alias-bg-layer-1, #f7f9fc); }
.dsh-rp-dialog .dsh-rp-card-import-primary { background: var(--dsw-alias-brand-primary, #3375db); border-color: var(--dsw-alias-brand-primary, #3375db); color: var(--dsw-alias-static-white, #fff); }
.dsh-rp-card-capabilities { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; }
.dsh-rp-card-capability { display: grid; gap: 5px; padding: 14px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #f7f9fc); }
.dsh-rp-card-capability strong { font-size: 24px; font-weight: 650; font-variant-numeric: tabular-nums; }
.dsh-rp-card-capability span { font-size: 12px; color: var(--dsw-alias-label-secondary, #667); }
.dsh-rp-card-capability[data-capability=interpreted] strong { color: #16805b; }
.dsh-rp-card-capability-details summary { padding: 8px 0; cursor: pointer; }
.dsh-rp-card-capability-row { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 8px 0; border-top: 1px solid var(--dsw-alias-border-l2, #d8dee8); }
.dsh-rp-card-import pre { max-height: 300px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
.dsh-rp-chat-opening-window { position: fixed; inset-inline: 12px; bottom: max(100px, calc(env(safe-area-inset-bottom) + 96px)); z-index: 8600; display: flex; justify-content: center; pointer-events: none; }
.dsh-rp-chat-opening-window .dsh-rp-opening-choice { width: min(580px, 100%); max-height: min(72vh, calc(100dvh - 150px)); overflow-y: auto; padding: 18px; border-radius: 16px; background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: 0 16px 55px rgba(20,35,65,.24); color: var(--dsw-alias-label-primary, #293246); }
.dsh-rp-opening-choice, .dsh-rp-opening-choice * { box-sizing: border-box; }
.dsh-rp-opening-choice-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.dsh-rp-opening-choice-head h3 { margin: 3px 0 10px; font-size: 19px; }
.dsh-rp-opening-choice-head small { font-size: 12px; color: var(--dsw-alias-brand-primary, #3375db); }
.dsh-rp-opening-choice .dsh-rp-decision-options { max-height: 150px; overflow-y: auto; overflow-x: hidden; flex-shrink: 0; padding: 3px; margin: -3px; }
.dsh-rp-opening-choice .dsh-rp-decision-option { background: var(--dsw-alias-bg-layer-2, #f7f9fc); color: inherit; }
.dsh-rp-opening-choice .dsh-rp-decision-option-active { border-color: var(--dsw-alias-brand-primary, #3375db); background: rgba(51,117,219,.09); }
.dsh-rp-opening-choice button:disabled { opacity: .55; cursor: not-allowed; }
.dsh-rp-opening-choice :is(button, pre):focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #3375db); outline-offset: 2px; }
.dsh-rp-opening-preview { margin: 12px 0 0; padding: 14px; min-height: 70px; max-height: 240px; overflow-y: auto; flex-shrink: 0; border-radius: 10px; background: var(--dsw-alias-bg-layer-2, #f7f9fc); white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.65; }
.dsh-rp-opening-recover { margin-top: 8px; padding: 8px; border: 0; background: transparent; color: var(--dsw-alias-brand-primary, #3375db); font: inherit; cursor: pointer; }
@media (max-width: 600px) { .dsh-rp-card-import-intro { align-items: flex-start; padding: 16px; } .dsh-rp-card-import-section, .dsh-rp-card-upload { padding: 14px; } .dsh-rp-opening-choice { padding: 14px; } .dsh-rp-opening-preview { max-height: 180px; } }
@media (prefers-reduced-motion: reduce) { .dsh-rp-opening-choice .dsh-rp-decision-option { transition: none; transform: none; } }
.dsh-rp-status-window {
  position: fixed; right: 14px; bottom: 14px; z-index: 8500; width: 264px; max-width: calc(100vw - 28px);
  background: var(--dsw-alias-bg-layer-1, #1c1e24); border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  background: rgb(from var(--dsw-alias-bg-layer-1, #1c1e24) r g b / 1);
  border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.4); padding: 10px 12px;
  font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-primary, #e8e8ec);
  max-height: 80vh; overflow-y: auto; container-type: inline-size; box-sizing: border-box; min-width: 0;
  display: flex; flex-direction: column;
}
.dsh-rp-status-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; cursor: move; touch-action: none; user-select: none; }
.dsh-rp-status-title { font-weight: 700; font-size: 13px; color: var(--dsw-alias-brand-primary, #7d9bff); cursor: move; }
.dsh-rp-status-resize {
  position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; cursor: nwse-resize;
  touch-action: none; opacity: .55;
  background: linear-gradient(135deg, transparent 50%, var(--dsw-alias-border-l2, rgba(128,128,128,.5)) 50%);
  border-bottom-right-radius: 11px;
}
.dsh-rp-status-resize:hover { opacity: 1; }
.dsh-rp-status-title { font-weight: 700; font-size: 13px; color: var(--dsw-alias-brand-primary, #7d9bff); }
.dsh-rp-status-min {
  display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: var(--dsw-alias-label-secondary, #999);
  width: 22px; height: 22px; border-radius: 5px; cursor: pointer; padding: 0;
}
.dsh-rp-status-min:hover { background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,.12)); }
.dsh-rp-status-field { margin: 2px 0; white-space: pre-wrap; word-break: break-word; }
.dsh-rp-status-emoji { display: inline-block; width: 22px; }
.dsh-rp-status-html {
  flex: none; overflow: visible;
  font-size: 12px; line-height: 1.6; word-break: break-word;
}
.dsh-rp-status-window .dsh-rp-status-author, .dsh-rp-status-dock .dsh-rp-status-author {
  display: flex; flex-direction: column; flex: 0 0 auto;
}
/* Author cards sometimes use a viewport-sized root with their own scrollbox.
   Adapt only that first layout root to the host's available height; nested
   author panels keep their own overflow rules and remain isolated. */
.dsh-rp-status-window .dsh-rp-status-html > [data-dsh-status-fill-root],
.dsh-rp-status-dock .dsh-rp-status-html > [data-dsh-status-fill-root] {
  box-sizing: border-box; width: 100%; min-height: 100%; height: auto !important;
  max-height: none !important; overflow: visible !important;
}
.dsh-rp-status-empty { display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; min-height: 160px; padding: 20px 12px; text-align: center; color: var(--dsw-alias-label-secondary, #999); }
.dsh-rp-status-stale { padding: 5px 0 8px; color: var(--dsw-alias-label-secondary, #999); font-size: 11px; }
.dsh-rp-status-html ul { list-style: none; padding: 0; margin: 0; }
.dsh-rp-status-html .f, .dsh-rp-status-html [class="f"] {
  cursor: pointer; border-radius: 8px; padding: 6px 9px; margin: 4px 0;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  background: var(--dsw-alias-bg-layer-2, transparent);
}
.dsh-rp-status-html .f:hover, .dsh-rp-status-html [class="f"]:hover { border-color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-status-options { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.dsh-rp-status-option {
  text-align: left; font: inherit; font-size: 12px; line-height: 1.5; padding: 6px 9px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  background: var(--dsw-alias-bg-layer-2, transparent); color: var(--dsw-alias-label-primary, inherit); cursor: pointer;
  white-space: pre-wrap; word-break: break-word;
}
.dsh-rp-status-option:hover { border-color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-status-badge {
  position: fixed; right: max(14px, env(safe-area-inset-right)); top: 62vh; bottom: auto; z-index: 8500;
  display: inline-flex; align-items: center; gap: 7px;
  padding: 7px 13px 7px 10px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  background: linear-gradient(135deg, var(--dsw-alias-bg-layer-1, #1c1e24) 0%, var(--dsw-alias-bg-layer-2, #23262e) 100%);
  box-shadow: 0 6px 20px rgba(0,0,0,.38);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  cursor: grab; user-select: none; touch-action: none;
  font-size: 12px; line-height: 1; color: var(--dsw-alias-label-primary, #e8e8ec);
  max-width: 240px;
  transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease;
}
.dsh-rp-status-badge:hover {
  transform: translateY(-1px);
  border-color: var(--dsw-alias-brand-primary, #4c7dff);
  box-shadow: 0 8px 24px rgba(0,0,0,.45), 0 0 12px rgba(76,125,255,.16);
}
.dsh-rp-status-badge:active { cursor: grabbing; }
.dsh-rp-status-badge-icon { color: var(--dsw-alias-brand-primary, #4c7dff); font-size: 13px; line-height: 1; }
.dsh-rp-status-badge-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.dsh-rp-status-badge-dot {
  width: 6px; height: 6px; border-radius: 50%; flex: none;
  background: #43d9a3; box-shadow: 0 0 6px rgba(67,217,163,.9);
  animation: dsh-rp-badge-pulse 2.2s ease-in-out infinite;
}
@keyframes dsh-rp-badge-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .4; } }
/* 酒馆管理与独立工具行位于工作区标题上方。 */
.dsh-rp-nav-entry {
  box-sizing: border-box; width: calc(100% - 4px); min-height: 36px; flex: none;
  display: flex; align-items: center; gap: 8px; padding: 7px 8px; margin: 0 2px 4px;
  border: none; border-radius: var(--dsw-radius-md, 8px); background: transparent;
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px;
  white-space: nowrap; cursor: pointer;
}
.dsh-rp-nav-icon { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 22px; flex: none; }
.dsh-rp-nav-icon svg { display: block; width: 18px; height: 18px; }
.dsh-rp-nav-label { overflow: hidden; text-overflow: ellipsis; }
.dsh-rp-nav-entry:hover:not(:disabled), .dsh-rp-tool-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-rp-nav-entry[aria-expanded="true"] { background: var(--dsw-alias-interactive-bg-hover); }
.dsh-rp-tool-button[aria-expanded="true"]:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsh-rp-nav-entry:disabled, .dsh-rp-tool-button:disabled { opacity: .4; cursor: default; }
.dsh-rp-nav-entry:focus-visible, .dsh-rp-tool-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4c7dff); outline-offset: -2px; }
.dsh-rp-nav-entry.dsh-rp-nav-rail { width: 36px; height: 36px; margin: 0 0 8px; padding: 0; justify-content: center; align-self: flex-start; }
.dsh-rp-tools {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px;
  box-sizing: border-box; padding: 4px; margin: 2px 0 12px; border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
}
.dsh-rp-tool-cell { min-width: 0; display: flex; align-items: center; justify-content: center; }
.dsh-rp-tool-button {
  position: relative; box-sizing: border-box; width: 100%; min-width: 0;
  height: 48px; padding: 6px 2px; margin: 0; border-radius: 7px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  border: none; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; line-height: 16px; cursor: pointer;
}
.dsh-rp-tool-button svg { display: block; width: 19px; height: 19px; flex: none; }
.dsh-rp-tool-label { white-space: nowrap; }
.dsh-rp-tools-rail {
  grid-template-columns: 36px; justify-content: center; padding: 0;
  margin: 0 auto 12px; border-radius: 0; background: transparent;
}
.dsh-rp-tools-rail .dsh-rp-tool-button {
  width: 36px; height: 36px; padding: 0; border-radius: 50%; color: var(--dsw-alias-label-primary);
}
/* Independent side chat: quiet Quickchat chrome follows the host theme. */
.dsh-rp-side-chat {
  --side-surface: var(--dsw-alias-bg-layer-1, #f5f4ef);
  --side-ink: var(--dsw-alias-label-primary, #2d2d2a);
  --side-muted: var(--dsw-alias-label-secondary, #777772);
  --side-tint: color-mix(in srgb, var(--side-ink) 5%, var(--side-surface));
  --side-line: color-mix(in srgb, var(--side-ink) 11%, transparent);
  position: fixed; z-index: 8000; right: 24px; bottom: 24px;
  width: min(560px, calc(100vw - 48px)); height: min(740px, calc(100dvh - 48px));
  display: flex; flex-direction: column; overflow: hidden; isolation: isolate; padding-bottom: 10px;
  border: 1px solid var(--side-line); border-radius: 28px;
  background: var(--side-surface); color: var(--side-ink);
  box-shadow: 0 18px 70px rgba(0, 0, 0, .12), 0 2px 12px rgba(0, 0, 0, .05);
  font: 15px/1.75 -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  animation: dsh-rp-side-enter .15s ease-out;
}
.dsh-rp-side-chat, .dsh-rp-side-chat * { box-sizing: border-box; }
.dsh-rp-side-chat button, .dsh-rp-side-chat textarea { font: inherit; }
.dsh-rp-side-chat textarea { color: inherit; }
.dsh-rp-side-chat button { cursor: pointer; }
.dsh-rp-side-chat button:disabled { cursor: default; opacity: .4; }
.dsh-rp-side-chat :is(button, textarea, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--side-ink)); outline-offset: 2px;
}
.dsh-rp-side-chat:focus { outline: none; }
.dsh-rp-side-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 12px 4px 16px; flex: none; }
.dsh-rp-side-title { min-width: 0; max-width: 65%; padding: 1px 10px; border-radius: 9px; background: var(--side-tint); color: var(--side-muted); font-size: 13px; line-height: 27px; font-weight: 500; }
.dsh-rp-side-head-actions { display: flex; gap: 2px; align-items: center; }
.dsh-rp-side-head:focus-visible { outline-offset: -4px; border-radius: 20px; }
.dsh-rp-side-icon, .dsh-rp-side-send { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 8px; border: 0; border-radius: 50%; background: transparent; }
.dsh-rp-side-icon { color: var(--side-muted) !important; }
.dsh-rp-side-icon svg, .dsh-rp-side-send svg { width: 18px; height: 18px; }
.dsh-rp-side-icon:hover:not(:disabled) { background: var(--side-tint); color: var(--side-ink) !important; }
.dsh-rp-side-resize { position: absolute; right: 3px; bottom: 2px; display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 3px; border: 0; border-radius: 8px; background: transparent; color: var(--side-muted); cursor: nwse-resize !important; touch-action: none; }
.dsh-rp-side-resize svg { width: 18px; height: 18px; }
.dsh-rp-side-resize:hover { color: var(--side-ink); }
.dsh-rp-side-resize:disabled { visibility: hidden; }
.dsh-rp-side-native { --dsh-chat-content-width: 100%; --dsh-composer-side-clearance: 8px; --dsh-chat-flow-gap: 20px; display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overscroll-behavior: contain; }
/* The native factory owns the transcript and pending composer. The capsule is
   the visible input only when no native interaction is waiting. */
.dsh-rp-side-native:not(.dsh-rp-side-native-pending) [data-composer-seat] { display: none; }
.dsh-rp-side-empty { flex: 1; min-height: 120px; display: flex; align-items: center; justify-content: center; color: var(--side-muted); }
.dsh-rp-side-empty p { margin: 0 0 30px; font-size: 19px; font-weight: 450; letter-spacing: -.02em; }
.dsh-rp-side-loading { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 120px; color: var(--side-muted); font-size: 13px; }
.dsh-rp-side-error { margin: 0; padding: 8px 24px 12px; color: var(--dsw-alias-state-danger, #b34b43); font-size: 12px; overflow-wrap: anywhere; }
.dsh-rp-side-error button { margin-left: 8px; color: inherit; border: 0; background: transparent; text-decoration: underline; }
.dsh-rp-side-composer { display: flex; flex-direction: column; gap: 3px; margin: 0 10px 10px; padding: 8px 8px 6px; border: 1px solid var(--side-line); border-radius: 25px; background: var(--side-surface); box-shadow: 0 2px 10px rgba(0, 0, 0, .025); flex: none; }
.dsh-rp-side-composer:focus-within { border-color: color-mix(in srgb, var(--side-ink) 24%, transparent); }
.dsh-rp-side-input-row { display: flex; gap: 8px; align-items: flex-end; }
.dsh-rp-side-composer textarea { flex: 1; min-width: 0; min-height: 36px; max-height: 132px; resize: none; border: 0; border-radius: 10px; background: transparent; padding: 6px 9px; line-height: 24px; }
.dsh-rp-side-composer textarea::placeholder { color: var(--dsw-alias-label-tertiary, #969690); white-space: nowrap; font-size: 13px; }
.dsh-rp-side-send { background: var(--side-ink); color: var(--side-surface) !important; transition: opacity .12s ease; }
.dsh-rp-side-send:hover:not(:disabled) { opacity: .8; }
.dsh-rp-side-send:disabled { opacity: .3; }
.dsh-rp-side-settings { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; min-width: 0; padding: 0 3px; }
.dsh-rp-side-picker { display: inline-flex; flex: none; min-width: 0; max-width: 100%; }
.dsh-rp-side-chip { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%; min-height: 32px; padding: 4px 6px; border: 0; border-radius: 10px; background: transparent; color: var(--side-muted); font-size: 12px !important; line-height: 20px !important; }
.dsh-rp-side-chip:hover:not(:disabled), .dsh-rp-side-chip[aria-expanded="true"] { background: var(--side-tint); color: var(--side-ink); }
.dsh-rp-side-chip-value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rp-side-settings svg { flex: none; width: 14px; height: 14px; pointer-events: none; }
.dsh-rp-side-settings .dsh-rp-side-chip-chevron { width: 12px; height: 12px; opacity: .65; }
.dsh-rp-side-settings .dsh-rp-side-model { flex: 0 1 auto; max-width: min(220px, 55%); }
.dsh-rp-side-permission { margin-left: auto; }
.dsh-rp-side-picker-menu[role="menu"] { z-index: 8100; max-width: calc(100vw - 24px); }
@keyframes dsh-rp-side-enter { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
@media (max-width: 600px) {
  .dsh-rp-side-chat { right: 8px; bottom: max(8px, env(safe-area-inset-bottom)); width: calc(100vw - 16px); height: min(740px, calc(100dvh - 16px - env(safe-area-inset-bottom))); border-radius: 24px; }
  .dsh-rp-side-head { padding: 10px 10px 2px 14px; }
  .dsh-rp-side-settings { gap: 2px; }
  .dsh-rp-side-icon, .dsh-rp-side-send { width: 40px; height: 40px; }
}
@media (prefers-reduced-motion: reduce) { .dsh-rp-side-chat { animation: none; } }
.dsh-rp-cluster-default { margin: 20px 0 28px; padding: 18px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4c7dff) 35%, transparent); border-left: 4px solid var(--dsw-alias-brand-primary, #4c7dff); border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4c7dff) 5%, var(--dsw-alias-bg-layer-1, #fffaf6)); }
.dsh-rp-cluster-default > .dsh-rp-item { padding: 12px 0 0; border: 0; background: transparent; }
.dsh-rp-cluster-scope { display: inline-block; font-size: 12px; font-weight: 600; color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-cluster-characters { padding-top: 18px; border-top: 1px solid var(--dsw-alias-border-l2, #ddd); }
.dsh-rp-cluster-characters > h4 { margin: 0 0 6px; }
/* 侧边停靠面板：与悬浮窗同款中性主题底（--dsw-alias-* 变量），
   美化全部交给卡片的 CSS/HTML/正则规则/JS（.f 委托）——空白卡也干净。 */
.dsh-rp-status-dock {
  position: fixed; left: 0; top: var(--dsh-frame-top-clearance, 0px); bottom: 0; z-index: 8550;
  width: min(320px, 84vw);
  background: var(--dsw-alias-bg-layer-1, #1c1e24);
  background: rgb(from var(--dsw-alias-bg-layer-1, #1c1e24) r g b / 1);
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  box-shadow: 6px 0 28px rgba(0,0,0,.35);
  color: var(--dsw-alias-label-primary, #e8e8ec);
  font-size: 12px; line-height: 1.6; overflow-y: auto; overflow-x: hidden;
  padding: 10px 12px 14px; container-type: inline-size; box-sizing: border-box; min-width: 0;
  display: flex; flex-direction: column;
  animation: dsh-rp-dock-in .16s ease-out;
}
@keyframes dsh-rp-dock-in { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }
@container (max-width: 260px) {
  .dsh-rp-status-window .dsh-rp-status-field, .dsh-rp-status-dock .dsh-rp-status-field { display: block; }
  .dsh-rp-status-window .dsh-rp-status-options, .dsh-rp-status-dock .dsh-rp-status-options { gap: 4px; }
}
@container (min-width: 420px) {
  .dsh-rp-status-window .dsh-rp-status-options, .dsh-rp-status-dock .dsh-rp-status-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.dsh-rp-status-dock-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 6px; padding-bottom: 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.25));
}
.rp-composer-compact [data-composer-card] { gap: 4px; padding-top: 4px; }
.rp-composer-compact [data-composer-card] [data-input-scroll] { max-height: min(20vh, 160px); }
.rp-composer-compact [data-composer-input] { padding-top: 2px; padding-bottom: 2px; }
.dsh-rp-decision-mount { position: relative; height: 36px; width: 100%; min-width: 0; flex: none; z-index: 20; pointer-events: none; }
.dsh-rp-decision-backdrop {
  position: absolute; bottom: 0; display: flex; justify-content: center;
  width: 100%; background: transparent; pointer-events: none;
}
.dsh-rp-decision-card {
  box-sizing: border-box; display: flex; flex-direction: column; width: min(560px, calc(100% - 16px)); max-height: min(42vh, 380px, var(--rp-decision-visible-height, 100vh)); overflow: hidden;
  background: var(--dsw-alias-bg-layer-1, #1c1e24);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));
  border-radius: 12px; box-shadow: 0 6px 22px rgba(0,0,0,.24);
  padding: 8px 10px; color: var(--dsw-alias-label-primary, #e8e8ec);
  pointer-events: auto;
}
.dsh-rp-decision-card-minimized { width: auto; max-width: calc(100% - 16px); height: 36px; padding: 6px 10px; }
.dsh-rp-decision-card-minimized .dsh-rp-decision-head { margin-bottom: 0; }
.dsh-rp-decision-card-minimized .dsh-rp-decision-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-rp-decision-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; cursor: grab; touch-action: none; user-select: none; }
.dsh-rp-decision-head:active { cursor: grabbing; }
.dsh-rp-decision-head-actions { display: inline-flex; align-items: center; gap: 2px; flex: none; }
.dsh-rp-decision-title { font-weight: 700; font-size: 14px; }
.dsh-rp-decision-question { font-size: 12.5px; color: var(--dsw-alias-label-secondary, #b8b8c2); margin-bottom: 10px; line-height: 1.5; }
.dsh-rp-decision-close { border: 0; background: transparent; color: var(--dsw-alias-label-tertiary, #9a9aa6); font-size: 18px; line-height: 1; cursor: pointer; padding: 2px 7px; border-radius: 6px; }
.dsh-rp-decision-close:hover { color: var(--dsw-alias-label-primary, #e8e8ec); background: rgba(127,127,127,.12); }
.dsh-rp-decision-options { display: flex; flex-direction: column; gap: 6px; }
.dsh-rp-decision-scroll { min-height: 0; overflow-y: auto; max-height: min(32vh, 310px); padding-right: 3px; overscroll-behavior: contain; }
.dsh-rp-decision-option {
  display: flex; align-items: flex-start; gap: 10px; width: 100%; text-align: left;
  padding: 7px 10px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28));
  background: var(--dsw-alias-bg-layer-2, #23262e);
  color: var(--dsw-alias-label-primary, #e8e8ec);
  font-size: 13px; line-height: 1.5; cursor: pointer; font-family: inherit;
  transition: border-color .12s ease, background .12s ease, transform .12s ease;
}
.dsh-rp-decision-option:hover { border-color: var(--dsw-alias-brand-primary, #4c7dff); transform: translateX(2px); }
.dsh-rp-decision-option-active { border-color: var(--dsw-alias-brand-primary, #4c7dff); background: rgba(76,125,255,.12); }
.dsh-rp-decision-key { flex: none; width: 20px; height: 20px; margin-top: 1px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: #fff; background: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-decision-heart { flex: none; margin-top: 2px; font-size: 13px; }
.dsh-rp-decision-label { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dsh-rp-decision-desc { font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #9a9aa6); line-height: 1.4; }
.dsh-rp-decision-confirm {
  margin-top: 10px; width: 100%; padding: 9px; border-radius: 10px; cursor: pointer; font-family: inherit;
  border: 1px solid var(--dsw-alias-brand-primary, #4c7dff);
  background: var(--dsw-alias-brand-primary, #4c7dff); color: #fff; font-size: 13px; font-weight: 600;
}
.dsh-rp-decision-confirm:disabled { opacity: .45; cursor: not-allowed; }
.dsh-rp-decision-custom { display: flex; gap: 8px; margin-top: 12px; }
.dsh-rp-decision-input {
  flex: 1; min-width: 0; padding: 9px 12px; border-radius: 10px; font-size: 13px; font-family: inherit;
  color: var(--dsw-alias-label-primary, #e8e8ec);
  background: var(--dsw-alias-bg-layer-2, #23262e);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28));
  outline: none;
}
.dsh-rp-decision-input:focus { border-color: var(--dsw-alias-brand-primary, #4c7dff); }
.dsh-rp-decision-send {
  flex: none; padding: 0 16px; border-radius: 10px; cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 600;
  border: 1px solid var(--dsw-alias-brand-primary, #4c7dff);
  background: transparent; color: var(--dsw-alias-brand-primary, #4c7dff);
}
.dsh-rp-decision-send:hover { background: rgba(76,125,255,.12); }
.dsh-rp-decision-send:disabled { opacity: .45; cursor: not-allowed; }
.dsh-rp-decision-busy { opacity: .72; pointer-events: none; }
/* 沉浸模式：隐藏工具/内部节点，正文阅读排版。
   注意：不隐藏 turn-tail —— 它承载操作行（复制/本轮用量/本轮用时/反馈/角色扮演按钮）。 */
/* Native Chat owns process folding and its expandable control. Permanent
   display:none here also hid the disclosure and made its contents uninspectable. */
.rp-immersive [data-chat-flow-kind="assistant-step"] {
  font-size: 15px;
  line-height: 1.9;
  text-align: start;
  text-align-last: auto;
}
.rp-immersive [data-chat-flow-kind="user"] { font-size: 14px; opacity: .92; }
@media (max-width: 768px) {
  .dsh-rp-actions { gap: 4px; }
  .dsh-rp-btn { padding: 1px 6px; font-size: 10px; }
}
`;
