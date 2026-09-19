const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function check() {
  const res = await fetch(`${url}/rest/v1/module_evaluations?topic_id=eq.b7bc53bb-95ed-4b79-a55b-1d9e6ca4728e&select=id,result`, {
    headers: { 'apikey': key, 'Authorization': `Bearer ${key}` }
  });
  const data = await res.json();
  console.log('Dialogue history in DB:', JSON.stringify(data[0]?.result?.dialogue_history, null, 2));
}

check();
