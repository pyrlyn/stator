interface Array<T> {}
interface Circle { name: string }
interface Shape { name: string }
declare const circle: Circle;
declare const shape: Shape;
const seen = circle;
const pair = [shape, circle];
const reversed = [circle, shape];
