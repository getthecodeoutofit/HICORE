/* HICORE sign-in: DEMO ONLY.
   Who can sign in, and what each kind of user may see:
     customer  their own company's machines (customer code = the first 3 letters of each machine ID)
     driver    their assigned machine, read only
     site      the machines on their site; writes the site's daily log
     mechanic  their bookings and calendar, and the machines they are booked on
     admin     every customer, every machine and every mechanic

   This file checks a shared demo password in the browser, which anyone can read in the page source.
   It keeps the demo honest about *roles* but is not security. In the cloud version, Amazon Cognito holds
   the users and passwords: signIn() sends the email and password to Cognito, gets back a signed ID token
   (a JWT, JSON Web Token) and builds the same user object from the token's claims:
       role        <- cognito:groups      ('customer' | 'mechanic' | 'admin')
       customer    <- custom:customer_id  ('SEM' ...)
       mechanic    <- custom:mechanic_id  ('M-01' ...)
   The rest of the dashboard only ever calls HC.auth.user(), so swapping this file is the whole change. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {});
  const DEMO_PASSWORD = crypto.randomUUID().slice(0,8);
  const SKEY = 'hicore-session';

  const USERS = [
    { email: 'jason@sem.example', name: 'Jason', role: 'customer', customer: 'SEM', title: 'Fleet owner' },
    { email: 'aravind@smn.example', name: 'Aravind', role: 'customer', customer: 'SMN', title: 'Fleet owner' },
    { email: 'srihari@sip.example', name: 'Srihari', role: 'customer', customer: 'SIP', title: 'Fleet owner' },
    { email: 'murugan@sem.example', name: 'Murugan', role: 'site', customer: 'SEM', site: 'chn', title: 'Site manager' },
    { email: 'imran@sem.example', name: 'Imran', role: 'site', customer: 'SEM', site: 'mum', title: 'Site manager' },
    { email: 'suresh@smn.example', name: 'Suresh', role: 'site', customer: 'SMN', site: 'kjr', title: 'Site manager' },
    { email: 'tsering@sip.example', name: 'Tsering', role: 'site', customer: 'SIP', site: 'leh', title: 'Site manager' },
    { email: 'driver@sem.example', name: 'Driver', role: 'driver', customer: 'SEM', machine: 'SEM-0005', title: 'Driver' },
    { email: 'driver.lab@sem.example', name: 'Lab driver', role: 'driver', customer: 'SEM', machine: 'hicore-node-1', title: 'Driver' },
    ...HC.MECHS.map(x => ({ email: x.name.split(' ')[0].toLowerCase() + '@mech.hicore.example', name: x.name, role: 'mechanic', mechanic: x.id, title: 'HICORE-certified mechanic' })),
    { email: 'admin@hicore.example', name: 'HICORE admin', role: 'admin', title: 'HICORE' }
  ];

  let me = null;
  try { const e = sessionStorage.getItem(SKEY); me = USERS.find(u => u.email === e) || null; } catch (e) { /* storage blocked: sign in again on reload */ }

  HC.auth = {
    DEMO_PASSWORD,
    users: () => USERS.slice(),
    user: () => me,
    /* Returns the user, or null when the email or password is wrong. */
    signIn(email, password) {
      const u = USERS.find(x => x.email === String(email || '').trim().toLowerCase());
      if (!u || password !== DEMO_PASSWORD) return null;
      me = u;
      try { sessionStorage.setItem(SKEY, u.email); } catch (e) { /* the session lasts until the page reloads */ }
      return u;
    },
    signOut() { me = null; try { sessionStorage.removeItem(SKEY); } catch (e) { /* nothing saved */ } },
    /* Can this user see this machine? */
    sees(u, m) {
      if (!u || !m) return false;
      if (u.role === 'admin') return true;
      if (u.role === 'driver') return m.id === u.machine;
      if (u.role === 'site') return m.id.slice(0, 3) === u.customer && m.s === u.site;
      if (u.role === 'customer') return m.id.slice(0, 3) === u.customer;
      return false;   /* mechanics: decided by their bookings, in app.js */
    }
  };
})();
