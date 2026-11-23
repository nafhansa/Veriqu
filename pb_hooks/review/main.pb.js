// review-service (konteks Ulasan dan Rating)
// Aturan: satu ulasan per pengguna per produk (indeks unik), pemilik tidak bisa
// diganti, dan hanya pemilik yang boleh mengubah atau menghapus ulasannya.

onRecordCreateRequest((e) => {
  const { userIdFromToken } = require(`${__hooks}/auth.js`)
  e.record.set("user_id", userIdFromToken(e.requestInfo().headers["authorization"]))
  e.next()
}, "reviews")

onRecordUpdateRequest((e) => {
  const { userIdFromToken } = require(`${__hooks}/auth.js`)
  const asli = e.record.original()
  if (!e.hasSuperuserAuth() && asli.get("user_id") !== userIdFromToken(e.requestInfo().headers["authorization"])) {
    throw new ForbiddenError("Hanya pemilik ulasan yang boleh mengubahnya.")
  }
  e.record.set("user_id", asli.get("user_id"))
  e.record.set("product_id", asli.get("product_id"))
  e.next()
}, "reviews")

onRecordDeleteRequest((e) => {
  const { userIdFromToken } = require(`${__hooks}/auth.js`)
  if (!e.hasSuperuserAuth() && e.record.get("user_id") !== userIdFromToken(e.requestInfo().headers["authorization"])) {
    throw new ForbiddenError("Hanya pemilik ulasan yang boleh menghapusnya.")
  }
  e.next()
}, "reviews")

// Rata-rata dikali 100 agar dipindai sebagai bilangan bulat (DynamicModel tidak menerima pecahan).
// Read model yang diterbitkan untuk signal-service: hanya hitungan, tanpa isi ulasan.
routerAdd("GET", "/api/internal/stats/{productId}", (e) => {
  const kunci = $os.getenv("INTERNAL_KEY")
  if (!kunci || e.request.header.get("X-Internal-Key") !== kunci) {
    throw new ForbiddenError("Khusus antarlayanan.")
  }
  const baris = new DynamicModel({ n: 0, rata100: 0 })
  $app.db()
    .newQuery("SELECT COUNT(*) AS n, CAST(ROUND(COALESCE(AVG(rating), 0) * 100) AS INTEGER) AS rata100 FROM reviews WHERE product_id = {:p}")
    .bind({ p: e.request.pathValue("productId") })
    .one(baris)
  return e.json(200, { reviewCount: baris.n, avgRating: baris.rata100 / 100 })
})
