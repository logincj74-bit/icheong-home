// Validate baseline/progressive JPEG, strip all APP and comment metadata.
export function cleanJpeg(bytes, maximum) {
  if(bytes.length<16||bytes.length>10485760||bytes[0]!==255||bytes[1]!==216) throw Error('올바른 JPEG 사진이 아닙니다.');
  const chunks=[bytes.slice(0,2)]; let p=2,width=0,height=0,scans=0,ended=false;
  while(p<bytes.length){
    const start=p; if(bytes[p++]!==255) throw Error('JPEG 구조 오류');
    while(bytes[p]===255)p++;
    const m=bytes[p++];
    if(m===217){chunks.push(bytes.slice(start,p));ended=true;break;}
    if(m===0||m===216||m===1||(m>=208&&m<=215)||p+2>bytes.length)throw Error('JPEG 구조 오류');
    const length=bytes[p]*256+bytes[p+1],end=p+length;
    if(length<2||end>bytes.length)throw Error('JPEG 길이 오류');
    if(m===192||m===194){if(length<8||width)throw Error('JPEG 프레임 오류');height=bytes[p+3]*256+bytes[p+4];width=bytes[p+5]*256+bytes[p+6];if(!width||!height||width>maximum||height>maximum)throw Error('사진 크기를 확인하세요.');}
    if(m===218){
      if(!width)throw Error('JPEG 프레임 누락');scans++;let q=end;
      while(q<bytes.length){if(bytes[q++]!==255)continue;const markerStart=q-1;while(bytes[q]===255)q++;const next=bytes[q];if(next===0||(next>=208&&next<=215)){q++;continue;}q=markerStart;break;}
      chunks.push(bytes.slice(start,q));p=q;continue;
    }
    if(!(m>=224&&m<=239)&&m!==254)chunks.push(bytes.slice(start,end));
    p=end;
  }
  if(!ended||p!==bytes.length||!width||!scans)throw Error('JPEG 사진이 손상됐습니다.');
  const result=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
  return {bytes:result,width,height};
}
