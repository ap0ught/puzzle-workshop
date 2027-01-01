export function pieceSymbol(it: any) {
    return it.type === 'pipe' ? (it.n === 3 || it.n === 4 || it.n === 6 || it.n === 7 ? '┗' : '━') : it.type === 'tile' ? it.n : it.type === 'switch' ? '☀' : it.type === 'tent' ? '⛺' : it.type === 'mirror' ? '◇' : it.type === 'gear' ? '⚙' : it.type === 'battery' ? 'ϟ' : it.type === 'wire' ? '∿' : it.n;
}