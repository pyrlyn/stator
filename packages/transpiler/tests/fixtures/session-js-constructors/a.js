function Point(x) {
  this.x = x;
}
Point.prototype.label = function () {
  return "point";
};
const Ctor = Point;
const called = Ctor(1);
const point = new Ctor(1);
const label = point.label();
function Marker() {}
Marker.prototype.value = 2;
const marker = new Marker();
const value = marker.value;
function Empty() {}
const empty = new Empty();
const Box = function () {
  this.width = 1;
};
const box = new Box();
const width = box.width;
