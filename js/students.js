/* ============================================================
   SİSTEMDE KAYITLI ÖĞRENCİLER
   ⚠️ 6. satıra KENDİ öğrenci numaranızı ve adınızı yazın!
   ============================================================ */

const STUDENTS = {
  '234442001': 'Halil Arslan',
  '234442003': 'Elif Karaca',
  '234442006': 'Mert Yıldırım',
  '234442007': 'Zeynep Aydın',
  '234442011': 'Kerem Demir',

  // 👇👇👇 BURAYI DEĞİŞTİRİN 👇👇👇
  '234442000': 'Sizin Adınız Soyadınız'
};

function getStudentName(studentNo) {
  if (studentNo === '000000000') return 'CEVAP ANAHTARI';
  return STUDENTS[studentNo] || null;
}

function isRegisteredStudent(studentNo) {
  return Object.prototype.hasOwnProperty.call(STUDENTS, studentNo);
}