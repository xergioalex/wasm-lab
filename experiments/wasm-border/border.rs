#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

static mut INPUT: [u8; 65536] = [0; 65536];
static mut OUTPUT: [u8; 65536] = [0; 65536];
#[unsafe(no_mangle)] pub extern "C" fn input() -> *mut u8 { &raw mut INPUT as *mut u8 }
#[unsafe(no_mangle)] pub extern "C" fn output() -> *mut u8 { &raw mut OUTPUT as *mut u8 }

#[unsafe(no_mangle)] pub extern "C" fn add(a: u32, b: u32) -> u32 { a.checked_add(b).unwrap() }

#[unsafe(no_mangle)] pub extern "C" fn upper(len: usize) -> usize {
    let (src, out) = unsafe { (&*(&raw const INPUT), &mut *(&raw mut OUTPUT)) };
    for (to, from) in out[..len].iter_mut().zip(&src[..len]) { *to = from.to_ascii_uppercase(); }
    len
}

// Checked, so that Rust does the same work as Blood, which always checks.
#[unsafe(no_mangle)] pub extern "C" fn collatz(limit: u32) -> u32 {
    let mut total = 0u32;
    for start in 1..limit {
        let mut n = start;
        while n != 1 {
            n = if n % 2 == 0 { n / 2 } else { n.checked_mul(3).and_then(|m| m.checked_add(1)).unwrap() };
            total = total.checked_add(1).unwrap();
        }
    }
    total
}
