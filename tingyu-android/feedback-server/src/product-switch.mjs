// Compact segmented scope in the unified shell; the old compatibility route retains its selector.
export function productSwitch(active, unified=false) {
  if (unified) {
    return `<div id="console-product" class="product-choice segmented" role="group" aria-label="管理产品">
      <button type="button" data-console-product="all" aria-pressed="true">全部</button>
      <button type="button" data-console-product="android" aria-pressed="false">Android</button>
      <button type="button" data-console-product="drive" aria-pressed="false">Drive</button>
    </div>`;
  }
  return `<label class="product-choice"><select id="console-product" aria-label="管理产品">
    <option value="android" ${active==='android'?'selected':''}>听屿 Android</option>
    <option value="drive" ${active==='drive'?'selected':''}>听屿 Drive</option>
  </select></label>`;
}
