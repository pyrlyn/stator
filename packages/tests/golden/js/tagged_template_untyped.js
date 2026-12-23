// A tag reached through a replaceable JS prototype returns an untyped value, as a call does.
function Html(prefix) {
  this.prefix = prefix;
}
Html.prototype.tag = function (parts) {
  return { text: this.prefix + parts[0] };
};

const html = new Html('<');
console.log(html.tag`one`.text);
Html.prototype.tag = function (parts) {
  return { size: 2, text: parts.raw[0] };
};
const result = html.tag`two\n`;
console.log(result.text, result);
