"use strict";
function inspectStream(bytes) {
 if(bytes.length>1024*1024 || bytes.readUInt32BE(0)!==0xaced0005)throw Error('stream_header');
 let position=4;
 const objects=[];
 const schemas=new Map();
 function take(n) {
   if(!Number.isSafeInteger(n)||n<0||position+n>bytes.length)throw Error('stream_length');
   const value=bytes.subarray(position,position+n);position+=n;return value;
 }
 const u8=()=>take(1)[0];
 const u16=()=>take(2).readUInt16BE(0);
 const i32=()=>take(4).readInt32BE(0);
 function utf(n=u16()){
   const source=take(n);
   let text='';
   for(let i=0;i<source.length;){
     const x=source[i++];
     if(x<128){text+=String.fromCharCode(x);continue;}
     if((x&224)===192&&i<source.length){text+=String.fromCharCode(((x&31)<<6)|(source[i++]&63));continue;}
     if((x&240)===224&&i+1<source.length){text+=String.fromCharCode(((x&15)<<12)|((source[i++]&63)<<6)|(source[i++]&63));continue;}
     throw Error('stream_utf');
   }
   return text;
 }
 function keep(x){
   if(objects.length>=4096)throw Error('stream_reference_budget');
   objects.push(x);return x;
 }
 function ref() {
   const p=i32()-0x7e0000;
   if(p<0||p>=objects.length)throw Error('stream_reference');
   return objects[p];
 }
 function primitive(type){
   switch(type){
    case 'Z':return u8()!==0;
    case 'B':return take(1).readInt8(0);
    case 'C':return String.fromCharCode(u16());
    case 'S':return take(2).readInt16BE(0);
    case 'I':return i32();
    case 'J':return take(8).readBigInt64BE(0).toString();
    case 'F':return take(4).readFloatBE(0);
    case 'D':return take(8).readDoubleBE(0);
    default:throw Error('stream_primitive');
   }
 }
 function annotations(level) {
   const data=[];
   while(position<bytes.length&&bytes[position]!==0x78){
     if(data.length>=2500)throw Error('stream_annotation_budget');
     data.push(value(level+1));
   }
   if(u8()!==0x78)throw Error('stream_annotation_end');
   return data;
 }
 function descriptor(level) {
   if(level>56)throw Error('stream_depth');
   switch(u8()){
     case 0x70:return null;
     case 0x71:return ref();
     case 0x72:{
       const name=utf();take(8);
       const schema=keep({name,flags:0,fields:[],parent:null});
       schemas.set(name,schema);
       schema.flags=u8();
       const count=u16();
       if(count>280)throw Error('stream_field_budget');
       for(let i=0;i<count;i++){
         const type=String.fromCharCode(u8());
         const key=utf();
         if(type==='L'||type==='[')value(level+1);
         schema.fields.push({type,key});
       }
       annotations(level+1);
       schema.parent=descriptor(level+1);
       return schema;
     }
     default:throw Error('stream_descriptor');
   }
 }
 function value(level=0) {
   if(level>56)throw Error('stream_depth');
   switch(u8()){
     case 0x70:return null;
     case 0x71:return ref();
     case 0x74:return keep(utf());
     case 0x7c:return keep(utf(Number(take(8).readBigUInt64BE(0))));
     case 0x77:return take(u8());
     case 0x7a:return take(i32());
     case 0x76:return keep({classReference:descriptor(level+1)?.name});
     case 0x7e:{
       const schema=descriptor(level+1);
       const e=keep({className:schema?.name,enum:null});
       e.enum=value(level+1);
       return e;
     }
     case 0x75:{
       const schema=descriptor(level+1);
       const arr=keep([]);
       const n=i32();
       if(n<0||n>16000)throw Error('stream_array_length');
       const type=schema.name[1];
       for(let i=0;i<n;i++)arr.push(type==='L'||type==='['?value(level+1):primitive(type));
       return arr;
     }
     case 0x73:{
       const schema=descriptor(level+1);
       const result=keep({className:schema?.name,fields:Object.create(null),extras:[]});
       const ancestors=[];
       for(let s=schema;s;s=s.parent){
         if(ancestors.length>=28||ancestors.includes(s))throw Error('stream_ancestry');
         ancestors.unshift(s);
       }
       for(const s of ancestors){
         if(s.flags&2){
           for(const {type,key} of s.fields)result.fields[key]=type==='L'||type==='['?value(level+1):primitive(type);
           if(s.flags&1)result.extras.push(...annotations(level+1));
         }else if((s.flags&4)&&(s.flags&8)){
           result.extras.push(...annotations(level+1));
         }else{throw Error('stream_class_flags');}
       }
       return result;
     }
     default:throw Error('stream_tag');
   }
 }
 const result=value();
 if(position!==bytes.length)throw Error('stream_trailing');
 return {result,schemas};
}
module.exports = { inspectStream };
