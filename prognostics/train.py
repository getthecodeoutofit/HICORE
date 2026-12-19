from experiment import *
import argparse
def main():
    import torch
    from torch import nn
    from sklearn.isotonic import IsotonicRegression
    cli=argparse.ArgumentParser()
    cli.add_argument('--epochs',type=int,required=True)
    cli.add_argument('--out',type=Path,default=BASE/'prognosis.json')
    args=cli.parse_args()
    if args.epochs<1 or args.out.exists():raise SystemExit('Choose positive epochs and an unused output file.')
    torch.manual_seed(2026)
    torch.set_num_threads(2)
    data=pd.read_csv(BASE/'episodes.csv.gz')
    d=load(data,'fit',2)
    x=torch.tensor(d['x'],dtype=torch.float32)
    y=torch.tensor(labels(d))
    net=nn.GRU(x.shape[2],24,batch_first=True)
    head=nn.Linear(24,len(HOURS)*4)
    opt=torch.optim.AdamW([*net.parameters(),*head.parameters()],lr=.002)
    for epoch in range(args.epochs):
        for i in torch.randperm(len(x)).split(128):
            pred=head(net(x[i])[0][:,-1]).view(-1,4)
            loss=nn.functional.cross_entropy(pred,y[i].flatten(),ignore_index=-1)
            opt.zero_grad()
            loss.backward()
            opt.step()
        print(epoch+1,float(loss.detach()))
    weights={k:v.detach().tolist() for k,v in {**net.state_dict(),**head.state_dict()}.items()}
    np.testing.assert_allclose(gru(d['x'][:8],weights),head(net(x[:8])[0][:,-1]).detach().numpy().reshape(8,-1,4),atol=2e-4)
    v=load(data,'validation',3)
    z=gru(v['x'],weights)
    h=hazards(v['state'])
    y=labels(v)
    def nll(alpha):
        pred=np.take_along_axis(fuse(h,z,alpha),np.maximum(y,0)[...,None],axis=2).squeeze(-1)
        return -np.log(np.maximum(pred[y>=0],EPS)).mean()
    alpha=float(min(np.linspace(0,1,21),key=nll))
    c=load(data,'calibration',3)
    risk=incidence(fuse(hazards(c['state']),gru(c['x'],weights),alpha)).sum(2)
    p,t=[0.],[0.]
    for j,hour in enumerate(HOURS):
        mask,event=observed(c,hour)
        p.extend(risk[mask,j]);t.extend(event[mask].sum(1))
    iso=IsotonicRegression(y_min=0,y_max=1,out_of_bounds='clip').fit(p,t)
    model=dict(version='hicore-phm-v1-synthetic',weights=weights,alpha=alpha,cal=[iso.X_thresholds_.tolist(),iso.y_thresholds_.tolist()])
    args.out.write_text(json.dumps(model,allow_nan=False))
    print('Saved local model',args.out,'No cloud upload.')
if __name__=='__main__':main()

