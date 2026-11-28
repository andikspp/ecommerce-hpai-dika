import axios from "axios";

// Helper keranjang yang dipakai halaman keranjang dan checkout.

// Satu bentuk item keranjang untuk localStorage, checkout, dan navbar.
// Item dari server berbentuk { id: <id cart item>, productId, qty, product }, item lokal { id: <id produk>, ... }.
export function toCartItem(item) {
    const product = item.product || item;
    const productId = item.productId ?? item.product?.id ?? item.id;
    return {
        id: productId,
        productId,
        name: product.name,
        price: product.price || 0,
        imageUrl: product.imageUrl,
        gambar: product.gambar,
        stock: product.stock,
        isActive: product.isActive,
        qty: item.qty || 1,
    };
}

export function readLocalCart() {
    try {
        return JSON.parse(localStorage.getItem("cart") || "[]").map(toCartItem);
    } catch {
        return [];
    }
}

// Ambil data terbaru tiap produk (harga, stok, status) dari server.
// Produk yang sudah dihapus admin (404) dikeluarkan dan namanya dikembalikan di removedNames.
export async function refreshCartItems(items) {
    const results = await Promise.all(items.map(async (item) => {
        try {
            const { data } = await axios.get(`/api/produk/${item.id}`);
            return {
                ...item,
                name: data.name,
                price: data.price || 0,
                imageUrl: data.imageUrl,
                gambar: data.gambar,
                stock: data.stock ?? 0,
                isActive: data.isActive !== false,
            };
        } catch (error) {
            if (error.response?.status === 404) return { removed: true, name: item.name };
            // Gagal karena jaringan/server: pakai data lama, stok tetap dicek ulang saat checkout
            return item;
        }
    }));
    return {
        items: results.filter((item) => !item.removed),
        removedNames: results.filter((item) => item.removed).map((item) => item.name || "Produk"),
    };
}

// Status stok satu item. stock bukan angka = belum diketahui (gagal memuat), tidak memblokir.
export function stockStatus(item) {
    const stockKnown = typeof item.stock === "number";
    const unavailable = item.isActive === false || (stockKnown && item.stock <= 0);
    const exceedsStock = !unavailable && stockKnown && item.qty > item.stock;
    return { stockKnown, unavailable, exceedsStock, hasProblem: unavailable || exceedsStock };
}
