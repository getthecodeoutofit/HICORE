from ml.generate_datasets import *
def main():
 rows=[]
 for node in range(1,6):
  for case in ['combined_faults','normal','hot_climate']:
   split='unseen_climate_load' if case=='hot_climate' else ['train','train','val','test','unseen_node'][node-1]
   df=build('life',case,node,25000+node,1500,10)
   for r in write(df,base/df.run_id.iloc[0],'parquet'):rows.append(dict(**r,family='life',scenario=case,split=split))
 pd.DataFrame(rows).to_csv(base/'extended.csv',index=False)
if __name__=='__main__':main()
