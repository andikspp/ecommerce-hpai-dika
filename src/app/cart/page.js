"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import Swal from "sweetalert2";
import { useCart } from "../CartContext";
import { getCurrentUser } from "@/lib/session";
import { productImageSrc } from "@/lib/imageUrl";
import { readLocalCart, toCartItem, refreshCartItems, stockStatus } from "@/lib/cart";

export default function CartPage() {
    const [cart, setCart] = useState([]);
    const [loading, setLoading] = useState(true);
    const [removedNames, setRemovedNames] = useState([]);
    const { setCartCount } = useCart();

    useEffect(() => {
        const fetchCart = async () => {
            const localCart = readLocalCart();
            const userId = (await getCurrentUser())?.id ?? null;

            let merged = localCart;
            if (userId) {
                let dbCart = [];
                try {
                    const res = await axios.get(`/api/cart/${userId}`);
                    dbCart = (res.data.items || []).map(toCartItem);
                } catch { }
                // Jumlah di perangkat ini diutamakan; item yang hanya ada di server ikut ditambahkan
                merged = [...localCart];
                dbCart.forEach((dbItem) => {
                    if (!merged.some((item) => item.id === dbItem.id)) merged.push(dbItem);
                });
            }

            const refreshed = await refreshCartItems(merged);
            setCart(refreshed.items);
            setRemovedNames(refreshed.removedNames);
            setLoading(false);
        };
        fetchCart();
    }, []);

    // Simpan setiap perubahan keranjang ke localStorage dan perbarui badge di navbar
    useEffect(() => {
        if (loading) return;
        localStorage.setItem("cart", JSON.stringify(cart));
        setCartCount(cart.reduce((sum, item) => sum + (item.qty || 0), 0));
    }, [cart, loading, setCartCount]);

    const total = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
    const totalQty = cart.reduce((sum, item) => sum + (item.qty || 0), 0);
    const hasProblem = cart.some((item) => stockStatus(item).hasProblem);

    const handleRemove = async (id) => {
        const index = cart.findIndex((item) => item.id === id);
        if (index === -1) return;
        const removedItem = cart[index];
        const newCart = cart.filter((item) => item.id !== id);
        setCart(newCart);

        // Keranjang kosong: kosongkan juga di server agar item tidak muncul lagi saat halaman dibuka ulang
        if (newCart.length === 0 && await getCurrentUser()) {
            try {
                await axios.post("/api/cart/save", { cart: [] });
            } catch (e) {
                console.error("Gagal menghapus cart di backend:", e);
            }
        }

        const result = await Swal.fire({
            toast: true,
            position: "bottom",
            icon: "success",
            title: `${removedItem.name || "Produk"} dihapus dari keranjang`,
            showConfirmButton: true,
            confirmButtonText: "Batalkan",
            confirmButtonColor: "#16a34a",
            timer: 4000,
            timerProgressBar: true,
        });
        if (result.isConfirmed) {
            setCart((current) => {
                if (current.some((item) => item.id === removedItem.id)) return current;
                const restored = [...current];
                restored.splice(Math.min(index, restored.length), 0, removedItem);
                return restored;
            });
        }
    };

    const handleQtyChange = (id, qty) => {
        if (!Number.isFinite(qty) || qty < 1) return;
        setCart((current) => current.map((item) => (item.id === id ? { ...item, qty } : item)));
    };

    const handleCheckout = async () => {
        if (hasProblem) return;

        if (!(await getCurrentUser())) {
            Swal.fire({
                icon: 'warning',
                title: 'Anda belum login',
                text: 'Silakan login terlebih dahulu untuk melanjutkan ke checkout.',
                confirmButtonText: 'Login',
                showCancelButton: true,
                cancelButtonText: 'Batal',
                confirmButtonColor: '#16a34a',
                cancelButtonColor: '#6b7280',
                customClass: {
                    popup: 'rounded-2xl'
                }
            }).then((result) => {
                if (result.isConfirmed) {
                    window.location.href = "/login?next=/checkout";
                }
            });
            return;
        }
        window.location.href = "/checkout";
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50 dark:from-gray-900 dark:via-green-900 dark:to-emerald-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto mb-4"></div>
                    <p className="text-gray-600 dark:text-gray-400">Memuat keranjang...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50 dark:from-gray-900 dark:via-green-900 dark:to-emerald-900">

            {/* Header */}
            <div className="bg-gradient-to-r from-green-600 to-emerald-600 dark:from-green-800 dark:to-emerald-800 py-12">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center text-white">
                        <h1 className="text-3xl lg:text-4xl font-bold mb-2">
                            Keranjang Belanja
                        </h1>
                        <p className="text-green-100">
                            Review produk pilihan Anda sebelum checkout
                        </p>
                    </div>
                </div>
            </div>

            {/* Progress Steps */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-6 mb-6">
                    <div className="flex items-center justify-center">
                        <div className="flex items-center space-x-4">
                            <div className="flex items-center">
                                <div className="w-8 h-8 bg-green-600 text-white rounded-full flex items-center justify-center text-sm font-semibold">
                                    1
                                </div>
                                <span className="ml-2 text-sm font-medium text-gray-900 dark:text-white">Keranjang</span>
                            </div>
                            <div className="w-12 h-0.5 bg-gray-300 dark:bg-gray-600"></div>
                            <div className="flex items-center">
                                <div className="w-8 h-8 bg-gray-300 dark:bg-gray-600 text-gray-600 dark:text-gray-400 rounded-full flex items-center justify-center text-sm font-semibold">
                                    2
                                </div>
                                <span className="ml-2 text-sm font-medium text-gray-500 dark:text-gray-400">Checkout</span>
                            </div>
                            <div className="w-12 h-0.5 bg-gray-300 dark:bg-gray-600"></div>
                            <div className="flex items-center">
                                <div className="w-8 h-8 bg-gray-300 dark:bg-gray-600 text-gray-600 dark:text-gray-400 rounded-full flex items-center justify-center text-sm font-semibold">
                                    3
                                </div>
                                <span className="ml-2 text-sm font-medium text-gray-500 dark:text-gray-400">Konfirmasi</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
                {/* Produk yang sudah dihapus admin dan dikeluarkan dari keranjang */}
                {removedNames.length > 0 && (
                    <div role="status" className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
                        <svg className="w-5 h-5 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <p className="flex-1 text-sm">
                            {removedNames.length === 1 ? "Produk ini" : "Produk berikut"} sudah tidak dijual dan dikeluarkan dari keranjang: <strong>{removedNames.join(", ")}</strong>.
                        </p>
                        <button
                            onClick={() => setRemovedNames([])}
                            className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100"
                            aria-label="Tutup pemberitahuan"
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                )}

                {cart.length === 0 ? (
                    // Empty Cart State
                    <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-12 text-center">
                        <div className="text-6xl mb-6">🛒</div>
                        <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-4">
                            Keranjang Anda Kosong
                        </h2>
                        <p className="text-gray-600 dark:text-gray-400 mb-8 max-w-md mx-auto">
                            Belum ada produk di keranjang. Mari mulai berbelanja produk herbal HPAI terbaik!
                        </p>
                        <Link
                            href="/product"
                            className="inline-flex items-center px-6 py-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl transition-colors duration-200"
                        >
                            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                            </svg>
                            Mulai Belanja
                        </Link>
                    </div>
                ) : (
                    <div className="grid lg:grid-cols-3 gap-8">
                        {/* Cart Items */}
                        <div className="lg:col-span-2">
                            <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-lg overflow-hidden">
                                <div className="p-6 border-b border-gray-200 dark:border-gray-700">
                                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">
                                        Produk ({cart.length} item)
                                    </h2>
                                </div>

                                <div className="divide-y divide-gray-200 dark:divide-gray-700">
                                    {cart.map((item) => (
                                        <CartItem
                                            key={item.id}
                                            item={item}
                                            onQtyChange={handleQtyChange}
                                            onRemove={handleRemove}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Order Summary */}
                        <div className="lg:col-span-1">
                            <div className="bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-6 sticky top-24">
                                <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-6">
                                    Ringkasan Pesanan
                                </h2>

                                <div className="mb-6">
                                    <div className="flex justify-between items-baseline text-lg font-bold text-gray-800 dark:text-white">
                                        <span>Total Harga <span className="text-sm font-normal text-gray-500 dark:text-gray-400">({totalQty} barang)</span></span>
                                        <span>Rp {total.toLocaleString("id-ID")}</span>
                                    </div>
                                </div>

                                {hasProblem && (
                                    <p className="mb-3 text-sm text-red-600 dark:text-red-400">
                                        Sesuaikan jumlah atau hapus produk yang ditandai merah sebelum checkout.
                                    </p>
                                )}

                                <button
                                    onClick={handleCheckout}
                                    disabled={hasProblem}
                                    className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-6 rounded-xl transition-colors duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-green-600"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                    Lanjut ke Checkout
                                </button>

                                <Link
                                    href="/product"
                                    className="w-full mt-3 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 font-semibold py-3 px-6 rounded-xl transition-colors duration-200 flex items-center justify-center gap-2"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                    </svg>
                                    Tambah Produk Lain
                                </Link>

                                {/* Trust Badges */}
                                <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
                                            <span className="text-green-500">🔒</span>
                                            <span>Transaksi 100% Aman</span>
                                        </div>
                                        <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
                                            <span className="text-green-500">🚚</span>
                                            <span>Pengiriman ke Seluruh Indonesia</span>
                                        </div>
                                        <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
                                            <span className="text-green-500">✅</span>
                                            <span>Produk Original HPAI</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

// Satu baris produk di keranjang. Jumlah dikendalikan halaman (satu sumber data),
// sehingga angka di input, subtotal, dan total ringkasan selalu sama.
function CartItem({ item, onQtyChange, onRemove }) {
    const { stockKnown, unavailable, exceedsStock } = stockStatus(item);
    const warningId = `stock-warning-${item.id}`;
    const productHref = `/product/${item.id}`;

    return (
        <div className={`p-6 transition-colors duration-200 ${exceedsStock || unavailable ? 'bg-red-50/60 dark:bg-red-900/10' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'}`}>
            <div className="flex flex-col sm:flex-row gap-4">
                {/* Product Image */}
                <Link href={productHref} className="flex-shrink-0">
                    <img
                        src={productImageSrc(item.imageUrl)}
                        alt={item.name || "Produk"}
                        className={`w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-xl border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-600 ${unavailable ? 'grayscale opacity-60' : ''}`}
                    />
                </Link>

                {/* Product Info */}
                <div className="flex-1 min-w-0">
                    <Link
                        href={productHref}
                        className="block text-lg font-semibold text-gray-800 dark:text-white hover:text-green-600 dark:hover:text-green-400 mb-1 truncate"
                    >
                        {item.name || "Produk"}
                    </Link>
                    <div className="text-xl font-bold text-green-600 dark:text-green-400 mb-3">
                        Rp {(item.price || 0).toLocaleString("id-ID")}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        {/* Quantity Controls */}
                        <div>
                            <div className={`inline-flex items-center border rounded-lg ${exceedsStock ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'} ${unavailable ? 'opacity-50' : ''}`}>
                                <button
                                    onClick={() => onQtyChange(item.id, item.qty - 1)}
                                    className="p-2 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors duration-200 rounded-l-lg disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                    disabled={unavailable || item.qty <= 1}
                                    aria-label="Kurangi jumlah"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                    </svg>
                                </button>
                                <input
                                    type="number"
                                    min="1"
                                    value={item.qty}
                                    disabled={unavailable}
                                    onChange={(e) => onQtyChange(item.id, Math.max(1, parseInt(e.target.value) || 1))}
                                    aria-label={`Jumlah ${item.name || "produk"}`}
                                    aria-invalid={exceedsStock}
                                    aria-describedby={exceedsStock || unavailable ? warningId : undefined}
                                    className={`w-16 px-3 py-2 text-center border-0 focus:ring-0 dark:bg-transparent disabled:cursor-not-allowed ${exceedsStock ? 'text-red-600 dark:text-red-400 font-semibold' : 'dark:text-white'}`}
                                />
                                <button
                                    onClick={() => onQtyChange(item.id, item.qty + 1)}
                                    className="p-2 hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors duration-200 rounded-r-lg disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                    disabled={unavailable || (stockKnown && item.qty >= item.stock)}
                                    aria-label="Tambah jumlah"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                    </svg>
                                </button>
                            </div>

                            {(exceedsStock || unavailable) && (
                                <p id={warningId} role="alert" className="mt-2 flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400">
                                    <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                                    </svg>
                                    {unavailable
                                        ? (item.isActive === false ? "Produk sedang tidak dijual. Hapus dari keranjang untuk melanjutkan." : "Stok habis. Hapus dari keranjang untuk melanjutkan.")
                                        : `Stok tidak mencukupi. Tersedia ${item.stock} unit.`}
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4">
                            {/* Subtotal */}
                            <div className="text-right">
                                <span className="text-sm text-gray-500 dark:text-gray-400">Subtotal: </span>
                                <span className="text-lg font-semibold text-gray-800 dark:text-white">
                                    Rp {((item.price || 0) * item.qty).toLocaleString("id-ID")}
                                </span>
                            </div>

                            {/* Remove Button */}
                            <button
                                onClick={() => onRemove(item.id)}
                                className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-all duration-200"
                                title="Hapus dari keranjang"
                                aria-label={`Hapus ${item.name || "produk"} dari keranjang`}
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
