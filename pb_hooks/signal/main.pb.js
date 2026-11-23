// signal-service (konteks Sinyal Kualitas Produk)
// Menggabungkan hitungan dari product, review, dan account service lewat REST.
// Tidak pernah membaca tabel service lain secara langsung.
// Jumlah 1 sampai 4 disembunyikan (null) agar tidak menunjuk ke satu orang.

routerAdd("GET", "/api/signals/products/{productId}", (e) => {
  // Autentikasi: satu kunci per kelompok, format KELOMPOK:KUNCI dipisah koma
  const dikirim = e.request.header.get("X-API-Key")
  let kelompok = ""
  if (dikirim) {
    ;($os.getenv("SIGNALS_API_KEYS") || "").split(",").forEach((s) => {
      const item = s.trim()
      const pecah = item.indexOf(":")
      if (pecah > 0 && item.slice(pecah + 1) === dikirim) {
        kelompok = item.slice(0, pecah)
      }
    })
  }
  if (!kelompok) {
    throw new UnauthorizedError("X-API-Key tidak valid.")
  }

  const id = e.request.pathValue("productId")
  const kunciDalam = { "X-Internal-Key": $os.getenv("INTERNAL_KEY") }
  const panggil = (url, headers) => {
    try {
      return $http.send({ url: url, method: "GET", headers: headers || {}, timeout: 5 })
    } catch (err) {
      throw new ApiError(503, "Layanan hulu tidak tersedia.", {})
    }
  }

  const produk = panggil("http://product-service:8090/api/collections/products/records/" + encodeURIComponent(id))
  if (produk.statusCode === 404) {
    throw new NotFoundError("Produk tidak ditemukan.")
  }
  if (produk.statusCode !== 200) {
    throw new ApiError(502, "Gagal membaca produk.", {})
  }
  const ulasan = panggil("http://review-service:8090/api/internal/stats/" + encodeURIComponent(id), kunciDalam)
  const fav = panggil("http://account-service:8090/api/internal/stats/" + encodeURIComponent(id), kunciDalam)
  const terkait = panggil("http://account-service:8090/api/internal/related/" + encodeURIComponent(id), kunciDalam)
  if (ulasan.statusCode !== 200 || fav.statusCode !== 200 || terkait.statusCode !== 200) {
    throw new ApiError(502, "Gagal membaca data hulu.", {})
  }

  // 0 ditampilkan apa adanya, 1 sampai 4 disembunyikan, 5 ke atas ditampilkan
  const samarkan = (n) => (n >= 1 && n <= 4 ? null : n)
  const jumlahUlasan = ulasan.json.reviewCount
  const rata = jumlahUlasan >= 5 ? Math.round(ulasan.json.avgRating * 10) / 10 : null

  return e.json(200, {
    productId: id,
    avgRating: rata,
    reviewCount: samarkan(jumlahUlasan),
    favoriteCount: samarkan(fav.json.favoriteCount),
    related: terkait.json.related,
    source: "veriqu",
    retrievedAt: new Date().toISOString(),
  })
})
