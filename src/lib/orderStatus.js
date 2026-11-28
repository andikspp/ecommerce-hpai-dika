// Status pesanan yang ditampilkan ke user dan admin: gabungan status pembayaran dan status pesanan.
// Di database, order yang belum dibayar pun berstatus "pending", jadi status pesanan saja tidak cukup.
//
//   unpaid     : menunggu pembayaran (belum bisa diproses admin)
//   cancelled  : tidak dibayar sampai batas waktu, atau pembayaran gagal (stok sudah dikembalikan)
//   pending | accepted | shipped | delivered | rejected : sudah lunas, mengikuti status pesanan
export function displayStatus(order) {
    if (order?.paymentStatus === "pending") return "unpaid";
    if (order?.paymentStatus === "failed" || order?.paymentStatus === "expired") return "cancelled";
    return order?.status;
}
