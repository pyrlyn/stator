declare namespace JSX { interface IntrinsicElements { [name: string]: object } interface Element { } }
function tag(a = <B />, B = () => <div />) { return [a, B]; }
