// Configuração pública do Supabase da PREVYA (projeto próprio, separado do Drop).
// A publishable key é pública por design — quem protege os dados é o RLS.
// NUNCA coloque aqui a secret/service_role key.
window.PREVYA_SUPABASE = {
  url: "https://hlthsiqrfshhgcpwtzye.supabase.co",
  publishableKey: "sb_publishable_Xwvv1STgyRPG5bFyWXEjKw_PMdtHKSP",
};
window.prevyaConfigOk = function () {
  var c = window.PREVYA_SUPABASE || {};
  return /^https:\/\/.+\.supabase\.co$/.test(c.url || "") &&
    !!c.publishableKey && c.publishableKey.indexOf("PREVYA_") !== 0;
};
