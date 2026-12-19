#include "../firmware/profile.h"
#include <iostream>
#include <iomanip>
int main(){
 int r[7]; double x[14];
 while(std::cin>>r[0]>>r[1]>>r[2]>>r[3]>>r[4]>>r[5]>>r[6]){
  int s=calc(r,127,true,x);
  for(auto v:x)std::cout<<std::setprecision(12)<<v<<" ";
  std::cout<<s<<"\n";
 }
}
