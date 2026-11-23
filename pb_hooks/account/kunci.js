// Modul bersama: rute antarlayanan hanya boleh dipanggil dengan INTERNAL_KEY.
module.exports = {
  cekKunci: (e) => {
    const kunci = $os.getenv("INTERNAL_KEY")
    if (!kunci || e.request.header.get("X-Internal-Key") !== kunci) {
      throw new ForbiddenError("Khusus antarlayanan.")
    }
  },
}
