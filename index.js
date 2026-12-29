import express from 'express';
import cors from 'cors';
import 'dotenv/config'
import { MongoClient } from 'mongodb';

const app = express();
const port = process.env.PORT || 5000;

// middleware
app.use(express.json());
app.use(cors());


const client = new MongoClient(`mongodb://${process.env.DB_USER}:${process.env.DB_PASSWORD}@ac-ddyxz3o-shard-00-00.3ylmuh3.mongodb.net:27017,ac-ddyxz3o-shard-00-01.3ylmuh3.mongodb.net:27017,ac-ddyxz3o-shard-00-02.3ylmuh3.mongodb.net:27017/?ssl=true&replicaSet=atlas-alp71r-shard-0&authSource=admin`);

export async function connectToMongoDB() {
    try {
        await client.connect();
        console.log("You successfully connected to MongoDB!");
        return client;
    } catch (err) {
        console.dir(err);
    }
}

const connectedClient = await connectToMongoDB();
const database = connectedClient.db("hermionedb");
const users = database.collection("user");

app.get('/', (req, res) => {
    res.send('Hermione is running!');
});

app.get('/users', async (req, res) => {
    const cursor = users.find({});
    const result = await cursor.toArray();
    res.send(result);
})

app.listen(port, () => {
    console.log(`Hermione is running on port ${port}`);
}); 