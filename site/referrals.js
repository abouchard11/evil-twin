(function () {
  const validCode = /^[a-z0-9-]{1,40}$/;
  const queryCode = new URLSearchParams(location.search).get('ref')?.toLowerCase();
  let cookieCode;
  try {
    cookieCode = document.cookie.match(/(?:^|;\s*)et_ref=([^;]*)/)?.[1].toLowerCase();
  } catch {
    // The URL referral still works if browser policy blocks cookie access.
  }

  const code = validCode.test(queryCode ?? '') ? queryCode : cookieCode;
  if (!validCode.test(code ?? '')) return;

  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = 'et_ref=' + code + '; Path=/; Max-Age=' + (90 * 86400) + '; SameSite=Lax' + secure;
  } catch {
    // Keep attributing this page's checkout links when the cookie cannot be saved.
  }

  for (const link of document.querySelectorAll('a[href^="https://buy.stripe.com/"]')) {
    const url = new URL(link.href);
    if (url.origin !== 'https://buy.stripe.com' || url.searchParams.has('client_reference_id')) continue;
    url.searchParams.set('client_reference_id', code);
    link.href = url.href;
  }
})();
