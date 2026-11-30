(function () {
  ['lang','theme'].forEach(function (kind) {
    var value=localStorage.getItem('parkfinder.v3.'+kind);
    if (!value) return;
    localStorage.setItem('parkfinder.v2.'+kind,value);
    localStorage.setItem('parkfinder_v3_op_'+kind,value);
    localStorage.setItem('parkfinder_v3_addons_'+kind,value);
  });
})();
