const RIVHIT = {
 sender: 'donotreply@rivhit.co.il', subject: 'פרטי עסקה שבוצעה',
 product: 'בונים בית ברוויט עם AI', terminal: '2363256', amount: 5000,
 terminalName: 'עצמאי שכיר בע״מ',
 labels: ['RevitaAI/Processed','RevitaAI/Review','RevitaAI/Error']
};
function settings(requireConnection = true) {
 const p=PropertiesService.getScriptProperties();
 const url=p.getProperty('RIVHIT_EMAIL_WEBHOOK_URL') || '';
 const secret=p.getProperty('RIVHIT_EMAIL_WEBHOOK_SECRET') || '';
 const start=Date.parse(p.getProperty('RIVHIT_START_AT') || '');
 const endRaw=p.getProperty('RIVHIT_DRY_RUN_END_AT');
 const dryRunEnd=endRaw?Date.parse(endRaw):null;
 if(!Number.isFinite(start)||(dryRunEnd!==null&&(!Number.isFinite(dryRunEnd)||dryRunEnd<=start)))throw Error('Check the explicit processing time window.');
 if(requireConnection&&(!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/rivhit-email-payment$/.test(url) || !/^[a-f0-9]{64}$/.test(secret))) throw Error('Set the webhook URL and secret.');
 return {url,secret,start,dryRunEnd,enabled:p.getProperty('RIVHIT_MODE')==='enabled'};
}