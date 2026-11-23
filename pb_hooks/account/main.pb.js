// account-service (konteks Akun dan Favorit)
// Hanya menerbitkan hitungan teragregasi untuk signal-service. Daftar favorit
// per pengguna tidak pernah keluar lewat rute ini.

routerAdd("GET", "/api/internal/stats/{productId}", (e) => {
  require(`${__hooks}/kunci.js`).cekKunci(e)
  const baris = new DynamicModel({ n: 0 })
  $app.db()
    .newQuery("SELECT COUNT(*) AS n FROM favorites WHERE product_id = {:p}")
    .bind({ p: e.request.pathValue("productId") })
    .one(baris)
  return e.json(200, { favoriteCount: baris.n })
})

// Produk yang sering difavoritkan bersama. Pasangan dengan kurang dari 5 pengguna dibuang.
routerAdd("GET", "/api/internal/related/{productId}", (e) => {
  require(`${__hooks}/kunci.js`).cekKunci(e)
  const id = e.request.pathValue("productId")
  const total = new DynamicModel({ n: 0 })
  $app.db().newQuery("SELECT COUNT(*) AS n FROM favorites WHERE product_id = {:p}").bind({ p: id }).one(total)

  const hasil = arrayOf(new DynamicModel({ lain: "", n: 0, favLain: 0 }))
  $app.db()
    .newQuery(
      "SELECT f2.product_id AS lain, COUNT(DISTINCT f1.user) AS n, " +
      "(SELECT COUNT(*) FROM favorites x WHERE x.product_id = f2.product_id) AS favLain " +
      "FROM favorites f1 JOIN favorites f2 ON f1.user = f2.user AND f2.product_id != f1.product_id " +
      "WHERE f1.product_id = {:p} GROUP BY f2.product_id " +
      "HAVING COUNT(DISTINCT f1.user) >= 5 ORDER BY n DESC LIMIT 5"
    )
    .bind({ p: id })
    .all(hasil)

  const related = hasil.map((r) => ({
    productId: r.lain,
    score: Math.round((r.n / (total.n + r.favLain - r.n)) * 100) / 100,
  }))
  return e.json(200, { related: related })
})
