// Memuat snap.js Midtrans sekali saja, dipakai halaman checkout dan detail pesanan (bayar ulang).
let snapPromise = null;

export function loadSnap() {
    if (typeof window === "undefined") return Promise.reject(new Error("Snap hanya tersedia di browser"));
    if (window.snap) return Promise.resolve(window.snap);
    if (snapPromise) return snapPromise;

    snapPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = process.env.NEXT_PUBLIC_MIDTRANS_SNAP_URL;
        script.setAttribute("data-client-key", process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY);
        script.async = true;
        script.onload = () => (window.snap ? resolve(window.snap) : reject(new Error("Snap gagal dimuat")));
        script.onerror = () => {
            snapPromise = null;
            script.remove();
            reject(new Error("Snap gagal dimuat"));
        };
        document.body.appendChild(script);
    });
    return snapPromise;
}

// Batas waktu bayar sebuah order (Date), dihitung dari waktu order dibuat.
export function paymentDeadline(order, expiryMinutes = 60) {
    if (!order?.createdAt) return null;
    return new Date(new Date(order.createdAt).getTime() + expiryMinutes * 60 * 1000);
}
