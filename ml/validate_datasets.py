from ml.generate_datasets import *
def main():
 manifest=pd.read_csv(base/'manifest.csv')
 if (base/'extended.csv').exists():manifest=pd.concat([manifest,pd.read_csv(base/'extended.csv')])
 assert manifest.groupby('run_id').split.nunique().max()==1
 assert manifest.query("split!='unseen_climate_load'").groupby('asset_id').split.nunique().max()==1
 count=0
 for rec in manifest.itertuples():
  p=base/rec.file
  assert p.stat().st_size==rec.bytes<=50000000
  d=pd.read_parquet(p) if p.suffix=='.parquet' else pd.read_csv(p,keep_default_na=False)
  assert not d.isna().any().any() and len(d)==rec.rows
  assert d.profile_hash.eq(HASH).all() and d.thresholds_hash.eq(TH).all()
  raw={k:d[k].values for k in R}
  for k,l,h in zip(R,S['raw_min'],S['raw_max']):
   assert d[k].between(l,h).all() and (d[k]%1==0).all(),k
  assert (d.echo_us.ne(0)|((d.sensor_ok&8)==0)).all()
  assert (d.flow_pulses_per_s.eq(0)|d.flow_pulses_per_s.ge(8)).all()
  for k,x in derive(raw).items():np.testing.assert_allclose(x,d[k],atol=1e-6,err_msg=k)
  assert d.loc[~d.pump_on,'flow_lpm'].eq(0).all()
  assert d.filter_dp_bar.max()<=4.02
  assert d.loc[d.oil_temp_c.lt(40)&d.filter_dp_bar.le(2.01)&d.h_filter.gt(.44),'filter_status'].eq('healthy').all()
  for c in C:
   health=d['h_'+c];r=d[c+'_rul_h'];active=r>=0
   assert health.between(0,1).all()
   assert np.all((r==0)==(d[c+'_status']=='critical'))
   assert np.allclose(r[active],np.maximum(0,(health[active]-.2)/.8)*d[c+'_life_h'][active],atol=.0001)
   for b in H:assert np.all((active&(r<=b))==d[c+'_within_'+str(b)])
  count+=len(d)
 print('Validated',count,'rows',HASH)
if __name__=='__main__':main()
