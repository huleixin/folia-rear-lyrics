// Shared product selector. Separate documents discard the previous product's forms and pending UI.
export function productSwitch(active) {
  return `<label class="product-choice"><select id="console-product" aria-label="管理产品">
    <option value="android" ${active==='android'?'selected':''}>听屿 Android</option>
    <option value="drive" ${active==='drive'?'selected':''}>听屿 Drive</option>
  </select></label>`;
}
