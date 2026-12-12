// @mode: js
function make() {
  class Box {
    constructor(n) {
      this.n = n;
    }
  }
  return Box;
}
console.log(new (make())(1).n);

function makeBox() {
  return class Box {
    constructor(n) {
      this.n = n;
    }
  };
}
console.log(new (makeBox())(3).n);