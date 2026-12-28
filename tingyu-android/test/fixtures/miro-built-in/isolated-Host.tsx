import React from 'react';
export default function Shell({children}:React.PropsWithChildren) {
  return <div style={{position:'absolute',inset:0,overflow:'hidden'}}>{children}</div>;
}
