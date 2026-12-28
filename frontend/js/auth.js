/* HICORE sign-in: who can sign in, and what each kind of user may see.
     customer  the owner: their own company's machines (customer code = the first 3 letters of each machine ID)
     site      the site manager (on Indian sites often called the plant and machinery in-charge): the machines on one
               site. They say which machines can work today and write the site log (js/site-log.js)
     mechanic  their bookings and calendar, and the machines they are booked on
     admin     every customer, every machine and every mechanic

   The password is checked by the website's server (api/session.js), which answers with a signed pass; the server then
   decides what this user may read and change (api/records.js). It is still a DEMO: every account shares one password,
   and it is printed on the sign-in page unless HICORE_SIGNIN_PASSWORD is set in Vercel. If the server has no shared
   records (a copy opened from a folder, or the cloud not linked), the password is checked here and everything stays in
   this browser. For real customers, Amazon Cognito takes over holding users and passwords: only signIn() and the
   server's pass check change, because the rest of the dashboard only ever calls HC.auth.user(). */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});
  const DEMO_PASSWORD = 'hicore';
  const SKEY = 'hicore-session';

  const USERS = [
    { email: 'jason@sem.example', name: 'Jason', role: 'customer', customer: 'SEM', title: 'Fleet owner' },
    { email: 'aravind@smn.example', name: 'Aravind', role: 'customer', customer: 'SMN', title: 'Fleet owner' },
    { email: 'srihari@sip.example', name: 'Srihari', role: 'customer', customer: 'SIP', title: 'Fleet owner' },
    { email: 'lab@sem.example', name: 'Deepak', role: 'site', customer: 'SEM', site: 'lab', title: 'Site manager' },
    { email: 'murugan@sem.example', name: 'Murugan', role: 'site', customer: 'SEM', site: 'chn', title: 'Site manager' },
    { email: 'imran@sem.example', name: 'Imran', role: 'site', customer: 'SEM', site: 'mum', title: 'Site manager' },
    { email: 'suresh@smn.example', name: 'Suresh', role: 'site', customer: 'SMN', site: 'kjr', title: 'Site manager' },
    { email: 'tsering@sip.example', name: 'Tsering', role: 'site', customer: 'SIP', site: 'leh', title: 'Site manager' },
    ...HC.MECHS.map(x => ({ email: x.name.split(' ')[0].toLowerCase() + '@mech.hicore.example', name: x.name, role: 'mechanic', mechanic: x.id, title: 'HICORE-certified mechanic' })),
    { email: 'admin@hicore.example', name: 'HICORE admin', role: 'admin', title: 'HICORE' }
  ];

  let me = null;
  try { const e = sessionStorage.getItem(SKEY); me = USERS.find(u => u.email === e) || null; } catch (e) { /* storage blocked: sign in again on reload */ }
  const enter = u => { me = u; try { sessionStorage.setItem(SKEY, u.email); } catch (e) { /* the session lasts until the page reloads */ } return { user: u }; };

  HC.auth = {
    DEMO_PASSWORD,
    users: () => USERS.slice(),
    user: () => me,
    /* { user } or { error } in words. */
    async signIn(email, password) {
      const mail = String(email || '').trim().toLowerCase(), u = USERS.find(x => x.email === mail), r = await HC.records.signIn(mail, password);
      if (r.ok && u) return enter(u);
      if (r.own || r.status === 401 || r.status === 429) return { error: r.error };
      return u && password === DEMO_PASSWORD ? enter(u) : { error: 'That email and password don’t match.' };   /* no shared records here: this browser only */
    },
    signOut() { me = null; if (HC.records) HC.records.signOut(); try { sessionStorage.removeItem(SKEY); } catch (e) { /* nothing saved */ } },
    /* Can this user see this machine? */
    sees(u, m) {
      if (!u || !m) return false;
      if (u.role === 'admin') return true;
      const customer = m.id.startsWith('hicore-node-') ? 'SEM' : m.id.slice(0,3);
      if (u.role === 'customer') return customer === u.customer;
      if (u.role === 'site') return customer === u.customer && m.s === u.site;
      return false;   /* mechanics: decided by their bookings, in app.js */
    }
  };
})();
