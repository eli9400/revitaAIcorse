function runRivhitPilot(){
 const config=settings();
 if(config.enabled||!config.dryRunEnd)throw new Error('Use dry-run mode and the previously verified test window.');
 const selection={};
 const candidate=scanRivhit(true,selection);
 if(!selection.complete||candidate?.exactSubject!==1||candidate.wouldApprove!==1||candidate.error!==0||!selection.candidateId)
  throw new Error('Pilot requires exactly one eligible test message in the verified window.');

 const liveStartAt=new Date().toISOString();
 const result=scanRivhit(false,{messageId:selection.candidateId});
 if(!result||result.error||result.matched+result.pending+result.duplicate!==1)
  throw new Error('Check the pilot log before retrying.');
 const repeat=scanRivhit(false,{messageId:selection.candidateId});
 if(repeat?.duplicate!==1||repeat.error!==0)
  throw new Error('Pilot replay did not return duplicate.');
 const summary={matched:result.matched,pending:result.pending,existing:result.duplicate,repeatDuplicate:repeat.duplicate,liveStartAt};
 console.log(JSON.stringify(summary));
 return summary;
}
