const { app } = require('@azure/functions');

app.timer('timerTrigger1', {
    schedule: '0 * * * * *',
    handler: (myTimer, context) => {
        context.log('Timer function processed request.');
    }
});
