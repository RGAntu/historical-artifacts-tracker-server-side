const express = require('express');
const app = express()
const port = process.env.PORT || 3000;



app.get('/', (req, res) => {
    res.send('Explore historical artifacts');
});

app.listen(port, () => {
    console.log(`Historical Artifacts server is running on port ${port}`);
});