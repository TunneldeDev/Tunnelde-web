import {marked} from 'marked';
import sanitize from 'sanitize-html';

/** @param {string} markdown */
export function releaseNotes(markdown) {
  return sanitize(marked.parse(markdown,{async:false, gfm:true}), {
    allowedTags: ['details','summary','h2','h3','h4','p','ul','li','ol','code','pre','em','strong','a','del','br','blockquote'],
    allowedAttributes:{a:['href']},
    allowedSchemes:['https'],
    allowProtocolRelative:false,
    transformTags:{
      a:(_tag,attrs)=>{
        const href=attrs.href??'';
        if(/^https:\/\/github\.com\/TunneldeDev\/Tunnelde\//.test(href)){
          return {tagName:'a',attribs:{href}};
        }
        return {tagName:'span',attribs:{}};
      }
    },
  });
}
