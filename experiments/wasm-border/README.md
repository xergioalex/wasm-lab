# The border between JavaScript and WebAssembly

The same small functions in JavaScript, Rust and [Blood](https://blood-lang.org/), to see what a call into WebAssembly costs and what the data it carries costs.

| Job (median of 15 rounds) | JavaScript | Rust | Blood |
| --- | --- | --- | --- |
| One million additions, one trip each | 5.7 ms | 7.1 ms | 7.0 ms |
| Upper-case a 43-letter line, 20,000 times | 1.2 ms | 8.0 ms | 7.5 ms |
| Upper-case a 61,600-letter page, 200 times | 2.1 ms | 10.3 ms | 3.4 ms |
| Collatz below 100,000, one trip | 25.7 ms | 17.0 ms | 18.3 ms |

Node 26 on an Intel i7-7700, December 2026. Your machine will give other numbers.

`measure.mjs` takes the two compiled modules. It rotates the order of the three sides in each round, and stops if their answers differ.

```bash
rustc --edition 2024 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C codegen-units=1 -C panic=abort -C strip=symbols border.rs -o rust.wasm
blood build border.root --release --cdylib --target wasm32-unknown-unknown -o blood.wasm
node measure.mjs rust.wasm blood.wasm
```

`border.blood` and `package.blood` are the source and the package file of the Blood side.
