/* ============================================================
   YEREL DEPOLAMA YÖNETİMİ (localStorage)
   ============================================================ */

const STORAGE = {
  KEY_ANSWER_KEY: 'optik_answer_key',
  KEY_RESULTS: 'optik_results',

  /* --- CEVAP ANAHTARI --- */
  saveAnswerKey(keyData) {
    localStorage.setItem(this.KEY_ANSWER_KEY, JSON.stringify(keyData));
  },
  getAnswerKey() {
    try {
      return JSON.parse(localStorage.getItem(this.KEY_ANSWER_KEY));
    } catch { return null; }
  },
  deleteAnswerKey() {
    localStorage.removeItem(this.KEY_ANSWER_KEY);
  },

  /* --- SONUÇLAR --- */
  saveResults(results) {
    localStorage.setItem(this.KEY_RESULTS, JSON.stringify(results));
  },
  getResults() {
    try {
      return JSON.parse(localStorage.getItem(this.KEY_RESULTS)) || [];
    } catch { return []; }
  },
  addResult(result) {
    const all = this.getResults();
    const idx = all.findIndex((r) => r.studentNo === result.studentNo);
    if (idx >= 0) all[idx] = result;
    else all.push(result);
    this.saveResults(all);
    return all;
  },
  deleteResult(studentNo) {
    const all = this.getResults().filter((r) => r.studentNo !== studentNo);
    this.saveResults(all);
    return all;
  },
  clearResults() {
    localStorage.removeItem(this.KEY_RESULTS);
  }
};