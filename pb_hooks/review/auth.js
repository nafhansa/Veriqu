// Modul bersama untuk review-service: menanyakan ke account-service siapa pemilik token.
// Identitas pengulas selalu berasal dari token, tidak pernah dari data kiriman aplikasi.
module.exports = {
  userIdFromToken: (token) => {
    if (!token) {
      throw new UnauthorizedError("Harus masuk terlebih dahulu.")
    }
    let res
    try {
      res = $http.send({
        url: "http://account-service:8090/api/collections/users/auth-refresh",
        method: "POST",
        headers: { Authorization: token },
        timeout: 5,
      })
    } catch (err) {
      throw new ApiError(503, "Layanan akun tidak tersedia.", {})
    }
    if (res.statusCode !== 200 || !res.json || !res.json.record || !res.json.record.id) {
      throw new UnauthorizedError("Token tidak valid.")
    }
    return res.json.record.id
  },
}
