declare module "pack" {
    export * from "one";
    export * from "two";
}
declare module "one" {
    export const dup: number;
}
declare module "two" {
    export const dup: string;
}
