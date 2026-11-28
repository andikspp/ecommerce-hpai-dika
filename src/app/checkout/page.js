"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import Swal from "sweetalert2";
import { getCurrentUser } from "@/lib/session";
import { productImageSrc } from "@/lib/imageUrl";
import { readLocalCart, toCartItem, refreshCartItems, stockStatus } from "@/lib/cart";
import { loadSnap } from "@/lib/midtrans";
import { useCart } from "../CartContext";

// Nama tampilan kurir. Daftar kurir yang valid dan ongkirnya datang dari backend (/api/checkout-options).
const COURIERS = {
    jne: { label: "JNE", icon: "🚚" },
    jnt: { label: "J&T Express", icon: "📦" },
    sicepat: { label: "SiCepat", icon: "⚡" },
    anteraja: { label: "AnterAja", icon: "🛵" },
    pos: { label: "POS Indonesia", icon: "📮" },
};

const EDIT_PROFILE_URL = "/profile/edit?next=/checkout";

function formatRupiah(value) {
    return `Rp ${(value || 0).toLocaleString("id-ID")}`;
}

// Kartu bagian checkout dengan header polos
function Section({ icon, title, subtitle, children }) {
    return (
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center gap-3">
                <div className="w-10 h-10 bg-green-100 dark:bg-green-900/40 text-green-600 dark:text-green-400 rounded-lg flex items-center justify-center flex-shrink-0">
                    {icon}
                </div>
                <div>
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">{title}</h2>
                    {subtitle && <p className="text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
                </div>
            </div>
            <div className="p-6">{children}</div>
        </div>
    );
}

function Notice({ tone = "amber", children }) {
    const tones = {
        amber: "bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-700 text-amber-800 dark:text-amber-200",
        red: "bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-700 text-red-800 dark:text-red-200",
    };
    return (
        <div role="status" className={`flex items-start gap-2 p-3 border rounded-xl text-sm ${tones[tone]}`}>
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
            <div>{children}</div>
        </div>
    );
}

export default function CheckoutPage() {
    const [cart, setCart] = useState([]);
    const [loading, setLoading] = useState(true);
    const [user, setUser] = useState(null);
    const [options, setOptions] = useState(null); // { ongkir, shippingMethods, paymentExpiryMinutes }
    const [shippingMethod, setShippingMethod] = useState("");
    const [note, setNote] = useState("");
    const [priceChangedNames, setPriceChangedNames] = useState([]);
    const [paying, setPaying] = useState(false);
    // Order yang sudah dibuat di sesi ini. Jika ada, "Bayar" membuka ulang pembayaran yang sama,
    // bukan membuat order baru (mencegah order ganda dan stok terpesan dua kali).
    const [placedOrder, setPlacedOrder] = useState(null);
    const { setCartCount } = useCart();

    useEffect(() => {
        // Halaman ini dijaga src/middleware.js (harus login). Data user diambil dari backend
        // memakai cookie sesi httpOnly yang dikirim browser otomatis.
        const loadCheckout = async () => {
            const me = await getCurrentUser();
            if (!me) {
                window.location.href = "/login?next=/checkout";
                return;
            }

            let items = readLocalCart();
            if (items.length === 0) {
                // Keranjang lokal kosong: ambil dari server
                try {
                    const res = await axios.get(`/api/cart/${me.id}`);
                    items = (res.data.items || []).map(toCartItem);
                } catch {
                    items = [];
                }
            }

            // Harga dan stok terbaru dari server, sekaligus profil dan pengaturan checkout
            const [refreshed, profileRes, optionsRes] = await Promise.all([
                refreshCartItems(items),
                axios.get("/api/profile").catch(() => null),
                axios.get("/api/checkout-options").catch(() => null),
            ]);

            // Ada produk yang dihapus, nonaktif, atau stoknya kurang: selesaikan dulu di keranjang
            if (refreshed.removedNames.length > 0 || refreshed.items.some((item) => stockStatus(item).hasProblem)) {
                window.location.replace("/cart");
                return;
            }

            const oldPriceById = new Map(items.map((item) => [item.id, item.price]));
            setPriceChangedNames(refreshed.items
                .filter((item) => oldPriceById.has(item.id) && oldPriceById.get(item.id) !== item.price)
                .map((item) => item.name));

            if (refreshed.items.length > 0) {
                localStorage.setItem("cart", JSON.stringify(refreshed.items));
            }
            setCart(refreshed.items);
            setUser(profileRes?.data || null);
            if (optionsRes?.data) {
                setOptions(optionsRes.data);
                setShippingMethod(optionsRes.data.shippingMethods?.[0] || "");
            }
            setLoading(false);
        };
        loadCheckout();
    }, []);

    // Muat snap.js lebih awal agar popup pembayaran langsung terbuka saat tombol ditekan
    useEffect(() => {
        loadSnap().catch(() => { });
    }, []);

    const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
    const ongkir = options?.ongkir ?? null;
    const hasAddress = Boolean(user?.alamat);
    const canPay = hasAddress && ongkir !== null && Boolean(shippingMethod) && cart.length > 0 && !paying;

    // Buka popup Snap untuk order yang sudah dibuat. Status "paid" TIDAK ditentukan di sini,
    // melainkan oleh webhook Midtrans ke backend. Callback ini hanya untuk mengarahkan user.
    const openPayment = async ({ orderId, snapToken }) => {
        const confirmationUrl = `/order-confirmation?id=${orderId}`;
        const goToOrder = () => { window.location.href = confirmationUrl; };

        let snap;
        try {
            snap = await loadSnap();
        } catch {
            await Swal.fire({
                icon: "warning",
                title: "Halaman Pembayaran Gagal Dimuat",
                text: "Pesanan sudah dibuat. Lanjutkan pembayaran dari halaman detail pesanan.",
                confirmButtonColor: "#16a34a",
            });
            goToOrder();
            return;
        }

        snap.pay(snapToken, {
            onSuccess: () => {
                Swal.fire({
                    icon: "success",
                    title: "Pembayaran Berhasil!",
                    text: "Mengarahkan ke detail pesanan...",
                    timer: 2000,
                    showConfirmButton: false,
                }).then(goToOrder);
            },
            onPending: () => {
                Swal.fire({
                    icon: "info",
                    title: "Menunggu Pembayaran",
                    text: "Silakan selesaikan pembayaran Anda. Status pesanan akan diperbarui otomatis.",
                    confirmButtonColor: "#16a34a",
                }).then(goToOrder);
            },
            onError: () => {
                Swal.fire({
                    icon: "error",
                    title: "Pembayaran Gagal",
                    text: "Anda bisa mencoba membayar lagi dari halaman detail pesanan.",
                    confirmButtonColor: "#16a34a",
                }).then(goToOrder);
            },
            onClose: () => {
                Swal.fire({
                    icon: "warning",
                    title: "Pembayaran Belum Selesai",
                    text: `Anda bisa melanjutkan pembayaran dari halaman detail pesanan. Pesanan dibatalkan otomatis jika tidak dibayar dalam ${options?.paymentExpiryMinutes || 60} menit.`,
                    confirmButtonColor: "#16a34a",
                }).then(goToOrder);
            },
        });
    };

    const handleBayar = async () => {
        if (placedOrder) {
            openPayment(placedOrder);
            return;
        }
        if (!canPay) return;

        setPaying(true);
        Swal.fire({
            title: "Memproses Pesanan...",
            html: "Mohon tunggu sebentar",
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading(),
        });

        try {
            // Server yang membuat order: harga, ongkir, dan total dihitung dari database.
            // Browser hanya mengirim produk + jumlah yang dibeli.
            const res = await axios.post("/api/create-transaction", {
                items: cart.map((item) => ({ productId: item.productId || item.id, qty: item.qty })),
                shippingMethod,
                note: note || "",
            });
            const placed = { orderId: res.data.orderId, snapToken: res.data.snapToken };
            setPlacedOrder(placed);

            // Order sudah tercatat (status pending) dan stok sudah dipesan,
            // jadi keranjang lokal dikosongkan sekarang.
            localStorage.removeItem("cart");
            setCartCount(0);

            Swal.close();
            await openPayment(placed);
        } catch (err) {
            setPaying(false);
            Swal.fire({
                icon: "error",
                title: "Gagal Checkout",
                // Pesan dari server, misalnya "Stok X tidak mencukupi" atau "Lengkapi alamat di profil"
                text: err.response?.data?.error || "Gagal memproses pesanan. Silakan coba lagi.",
                confirmButtonColor: "#16a34a",
            });
        }
    };

    const shippingOptions = (options?.shippingMethods || []).map((value) => ({
        value,
        ...(COURIERS[value] || { label: value.toUpperCase(), icon: "🚚" }),
    }));

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50 dark:from-gray-900 dark:via-green-900 dark:to-emerald-900 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto mb-4"></div>
                    <p className="text-gray-600 dark:text-gray-400">Memuat checkout...</p>
                </div>
            </div>
        );
    }

    if (!cart.length) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50 dark:from-gray-900 dark:via-green-900 dark:to-emerald-900 flex items-center justify-center">
                <div className="text-center bg-white dark:bg-gray-800 rounded-3xl shadow-lg p-12 max-w-md mx-4">
                    <div className="text-6xl mb-6">🛒</div>
                    <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-4">
                        Keranjang Kosong
                    </h2>
                    <p className="text-gray-600 dark:text-gray-400 mb-8">
                        Silakan tambahkan produk ke keranjang terlebih dahulu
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
            </div>
        );
    }

    const addressLine = user
        ? [user.kelurahan, user.kecamatan, user.kota, user.provinsi].filter(Boolean).join(", ") + (user.kodePos ? ` ${user.kodePos}` : "")
        : "";

    return (
        <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-green-50 to-teal-50 dark:from-gray-900 dark:via-green-900 dark:to-emerald-900">

            {/* Header */}
            <div className="bg-gradient-to-r from-green-600 to-emerald-600 dark:from-green-800 dark:to-emerald-800 py-12">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-4 text-white">
                        <Link
                            href="/cart"
                            className="p-2 hover:bg-white/10 rounded-lg transition-colors duration-200"
                            aria-label="Kembali ke keranjang"
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                            </svg>
                        </Link>
                        <div>
                            <h1 className="text-3xl lg:text-4xl font-bold">
                                Checkout
                            </h1>
                            <p className="text-green-100 mt-1">
                                Konfirmasi pesanan dan selesaikan pembayaran
                            </p>
                        </div>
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
                                    ✓
                                </div>
                                <span className="ml-2 text-sm font-medium text-gray-900 dark:text-white">Keranjang</span>
                            </div>
                            <div className="w-12 h-0.5 bg-green-600"></div>
                            <div className="flex items-center">
                                <div className="w-8 h-8 bg-green-600 text-white rounded-full flex items-center justify-center text-sm font-semibold">
                                    2
                                </div>
                                <span className="ml-2 text-sm font-medium text-gray-900 dark:text-white">Checkout</span>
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

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
                {priceChangedNames.length > 0 && (
                    <div className="mb-6">
                        <Notice>
                            Harga {priceChangedNames.length === 1 ? "produk ini" : "beberapa produk"} sudah berubah sejak dimasukkan ke keranjang: <strong>{priceChangedNames.join(", ")}</strong>. Ringkasan di bawah memakai harga terbaru.
                        </Notice>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                    {/* Left Column - Order Details */}
                    <div className="lg:col-span-2 space-y-6">

                        {/* Shipping Address */}
                        <Section
                            title="Alamat Pengiriman"
                            subtitle="Penerima dan alamat tujuan"
                            icon={
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                            }
                        >
                            {user ? (
                                <div className="space-y-4">
                                    <div className="flex items-start gap-4">
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-gray-900 dark:text-white">
                                                {user.name || user.username}
                                                {user.Telepon && (
                                                    <span className="font-normal text-gray-600 dark:text-gray-400"> · {user.Telepon}</span>
                                                )}
                                            </p>
                                            {hasAddress && (
                                                <>
                                                    <p className="mt-1 text-gray-800 dark:text-gray-200">{user.alamat}</p>
                                                    {addressLine && (
                                                        <p className="text-sm text-gray-600 dark:text-gray-400">{addressLine}</p>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                        <Link
                                            href={EDIT_PROFILE_URL}
                                            className="text-green-600 hover:text-green-700 text-sm font-medium flex-shrink-0"
                                        >
                                            {hasAddress ? "Ubah" : "Isi Alamat"}
                                        </Link>
                                    </div>
                                    {!hasAddress && (
                                        <Notice tone="red">
                                            Alamat pengiriman belum diisi. <Link href={EDIT_PROFILE_URL} className="font-medium underline">Lengkapi alamat</Link> untuk melanjutkan pembayaran.
                                        </Notice>
                                    )}
                                    {hasAddress && !user.Telepon && (
                                        <Notice>
                                            Nomor HP belum diisi. Kurir mungkin perlu menghubungi Anda. <Link href={EDIT_PROFILE_URL} className="font-medium underline">Tambahkan nomor HP</Link>
                                        </Notice>
                                    )}
                                </div>
                            ) : (
                                <Notice tone="red">
                                    Data profil gagal dimuat. Muat ulang halaman untuk mencoba lagi.
                                </Notice>
                            )}
                        </Section>

                        {/* Shipping Method */}
                        <Section
                            title="Metode Pengiriman"
                            subtitle={ongkir !== null ? `Ongkir sama untuk semua kurir: ${formatRupiah(ongkir)}` : "Pilih kurir pengiriman"}
                            icon={
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                                </svg>
                            }
                        >
                            {options ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {shippingOptions.map((option) => (
                                        <label
                                            key={option.value}
                                            className={`flex items-center gap-3 p-4 border-2 rounded-xl cursor-pointer transition-colors duration-200 ${shippingMethod === option.value
                                                ? "border-green-500 bg-green-50 dark:bg-green-900/30"
                                                : "border-gray-200 dark:border-gray-600 hover:border-green-300 dark:hover:border-green-500"
                                                }`}
                                        >
                                            <input
                                                type="radio"
                                                name="shipping"
                                                value={option.value}
                                                checked={shippingMethod === option.value}
                                                onChange={(e) => setShippingMethod(e.target.value)}
                                                className="sr-only"
                                            />
                                            <span className="text-2xl" aria-hidden="true">{option.icon}</span>
                                            <span className="flex-1 font-semibold text-gray-900 dark:text-white">{option.label}</span>
                                            <span className="text-sm text-gray-600 dark:text-gray-400">{formatRupiah(ongkir)}</span>
                                        </label>
                                    ))}
                                </div>
                            ) : (
                                <Notice tone="red">
                                    Pilihan pengiriman gagal dimuat. Muat ulang halaman untuk mencoba lagi.
                                </Notice>
                            )}
                        </Section>

                        {/* Order Notes */}
                        <Section
                            title="Catatan Pesanan"
                            subtitle="Opsional, untuk penjual"
                            icon={
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                                </svg>
                            }
                        >
                            <textarea
                                className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-green-500 focus:border-transparent dark:bg-gray-700 dark:text-white transition-all duration-200 resize-none"
                                placeholder="Contoh: Tolong bungkus kado, ya. Jangan lupa sertakan kartu ucapan."
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={500}
                                rows="3"
                                aria-label="Catatan pesanan"
                            />
                        </Section>
                    </div>

                    {/* Right Column - Order Summary */}
                    <div className="lg:col-span-1">
                        <div className="sticky top-6">
                            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg overflow-hidden">
                                <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">Ringkasan Pesanan</h2>
                                    <p className="text-sm text-gray-500 dark:text-gray-400">{cart.length} produk, {totalQty} barang</p>
                                </div>

                                <div className="p-6">
                                    {/* Items List */}
                                    <div className="space-y-3 mb-6">
                                        {cart.map((item) => (
                                            <div key={item.id} className="flex items-center gap-3">
                                                <img
                                                    src={productImageSrc(item.imageUrl)}
                                                    alt={item.name || "Produk"}
                                                    className="w-14 h-14 object-cover rounded-lg border border-gray-200 dark:border-gray-600 flex-shrink-0"
                                                />
                                                <div className="flex-1 min-w-0">
                                                    <h3 className="font-medium text-gray-900 dark:text-white truncate">{item.name || "Produk"}</h3>
                                                    <p className="text-sm text-gray-500 dark:text-gray-400">{item.qty} × {formatRupiah(item.price)}</p>
                                                </div>
                                                <p className="text-sm font-semibold text-gray-900 dark:text-white">
                                                    {formatRupiah(item.price * item.qty)}
                                                </p>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Price Breakdown */}
                                    <div className="space-y-3 border-t border-gray-200 dark:border-gray-700 pt-4">
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Subtotal ({totalQty} barang)</span>
                                            <span className="font-semibold text-gray-900 dark:text-white">{formatRupiah(subtotal)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-gray-600 dark:text-gray-400">Ongkos Kirim</span>
                                            <span className="font-semibold text-gray-900 dark:text-white">
                                                {ongkir !== null ? formatRupiah(ongkir) : "-"}
                                            </span>
                                        </div>
                                        <div className="flex justify-between text-lg font-bold pt-3 border-t border-gray-200 dark:border-gray-700">
                                            <span className="text-gray-900 dark:text-white">Total Bayar</span>
                                            <span className="text-green-600 dark:text-green-400">
                                                {ongkir !== null ? formatRupiah(subtotal + ongkir) : "-"}
                                            </span>
                                        </div>
                                    </div>

                                    {!hasAddress && user && (
                                        <p className="mt-4 text-sm text-red-600 dark:text-red-400">
                                            Lengkapi alamat pengiriman untuk melanjutkan.
                                        </p>
                                    )}

                                    {/* Payment Button */}
                                    <button
                                        onClick={handleBayar}
                                        disabled={!placedOrder && !canPay}
                                        className="w-full mt-4 bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-6 rounded-xl shadow-lg transition-colors duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-green-600"
                                    >
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                        </svg>
                                        {paying && !placedOrder ? "Memproses..." : "Bayar Sekarang"}
                                    </button>

                                    <div className="mt-4 text-center">
                                        <Link
                                            href="/cart"
                                            className="text-green-600 hover:text-green-700 text-sm font-medium inline-flex items-center justify-center gap-1"
                                        >
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                            </svg>
                                            Kembali ke Keranjang
                                        </Link>
                                    </div>
                                </div>
                            </div>

                            {/* Security Notice */}
                            <div className="mt-6 p-4 bg-white/70 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 rounded-xl">
                                <div className="flex items-start gap-3">
                                    <svg className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                                    </svg>
                                    <div>
                                        <p className="text-gray-800 dark:text-gray-200 text-sm font-medium">
                                            Pembayaran Aman
                                        </p>
                                        <p className="text-gray-600 dark:text-gray-400 text-xs mt-1">
                                            Transaksi dilindungi dengan enkripsi SSL dan diproses melalui Midtrans
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
