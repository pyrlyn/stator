declare function log(value: unknown): void;
declare function fail(): never;

export function clauses(x: number, y: boolean): string {
    switch (x) {
        case 1:
            log(1);
        case 2:
        case 3:
            log(3);
            break;
        case 4:
            if (y) break;
        case 5:
            if (y) break;
            else return "five";
        case 6:
            throw new Error("six");
        case 7:
            fail();
        case 8: {
        }
        case 9:
            while (true) log(9);
        case 10:
            switch (y) {
                case true:
                    return "ten";
                case false:
                    return "not ten";
            }
        case 11:
            try {
                return "eleven";
            } finally {
                log(11);
            }
        case 12:
            for (;;) {
                if (y) break;
            }
        default:
            log(0);
        case 13:
            log(13);
    }
    return "";
}

// The last clause has nothing to fall into, and neither has an empty one.
export function last(x: 1 | 2): void {
    switch (x) {
        case 1:
        default:
        case 2:
            log(2);
    }
}
