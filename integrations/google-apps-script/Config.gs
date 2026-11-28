const RIVHIT = {
 sender: 'donotreply@rivhit.co.il', subject: 'פרטי עסקה שבוצעה',
 product: 'בונים בית ברוויט עם AI', terminal: '2363256', amount: 5000,
 terminalName: 'עצמאי שכיר בע״מ',
 labels: ['RevitaAI/Processed','RevitaAI/Review','RevitaAI/Error']
};
function settings() {
 const p=PropertiesService.getScriptProperties();
 const url=p.getProperty('RIVHIT_EMAIL_WEBHOOK_URL') || '';
 const secret=p.getProperty('RIVHIT_EMAIL_WEBHOOK_SECRET') || '';
 const start=Date.parse(p.getProperty('RIVHIT_START_AT') || '');
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/rivhit-email-payment$/.test(url) || !/^[a-f0-9]{64}$/.test(secret) || !Number.isFinite(start)) throw Error('Set webhook URL, secret and an explicit start date.');
 return {url,secret,start,enabled:p.getProperty('RIVHIT_MODE')==='enabled'};
}