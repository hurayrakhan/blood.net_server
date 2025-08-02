require('dotenv').config();
const express = require('express');
const cors = require('cors');
const app = express();
const port = process.env.PORT || 5000;
const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

// middlewares
app.use(cors({
    origin: ['http://localhost:5173', 'https://blood-net-12.web.app'],
    credentials: true,
}));

app.use(express.json());


const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const verifyFirebaseToken = require('./VerifyFirebaseToken/verifyFirebaseToken');
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASSWORD}@cluster0.4kv6tdj.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    }
});

async function run() {
    try {
        // Connect the client to the server	(optional starting in v4.7)
        // await client.connect();

        const db = client.db("bloodNetDb");
        const usersCollection = db.collection("users");
        const donationsCollection = db.collection("donations");
        const blogsCollection = db.collection("blogs");
        const fundingCollection = db.collection("fundings");

        // PUT: Upsert user by email
        app.put('/users', async (req, res) => {
            try {
                const { email, ...newUserData } = req.body;
                if (!email) return res.status(400).send({ error: 'Email is required' });

                const existingUser = await usersCollection.findOne({ email });

                if (existingUser) {
                    // Only update fields that are missing or empty
                    const updatedFields = {};
                    for (let key in newUserData) {
                        if (!existingUser[key] || existingUser[key] === '') {
                            updatedFields[key] = newUserData[key];
                        }
                    }

                    await usersCollection.updateOne(
                        { email },
                        { $set: updatedFields }
                    );
                } else {
                    // Create new user if doesn't exist
                    await usersCollection.insertOne({ email, ...newUserData });
                }

                res.send({ success: true });
            } catch (error) {
                res.status(500).send({ error: error.message });
            }
        });

        // PATCH user profile (update partial fields)
        app.patch('/users/:email', verifyFirebaseToken, async (req, res) => {
            const email = req.params.email;
            const updates = req.body;

            try {
                const updateDoc = {
                    $set: {
                        ...(updates.name && { name: updates.name }),
                        ...(updates.avatar && { avatar: updates.avatar }),
                        ...(updates.coverPhoto && { coverPhoto: updates.coverPhoto }),
                        ...(updates.bloodGroup && { bloodGroup: updates.bloodGroup }),
                        ...(updates.district && { district: updates.district }),
                        ...(updates.upazila && { upazila: updates.upazila }),
                        ...(updates.phone && { phone: updates.phone }),
                        ...(updates.dob && { dob: updates.dob }),
                    }
                };

                const result = await usersCollection.updateOne({ email }, updateDoc);

                if (result.matchedCount === 0) {
                    return res.status(404).send({ message: 'User not found' });
                }

                res.send({ message: 'User updated successfully' });
            } catch (error) {
                console.error('Error updating user:', error);
                res.status(500).send({ error: 'Failed to update user' });
            }
        });

        // GET: User Profile
        // GET: Fetch user by email (public profile)
        app.get('/users/:email', async (req, res) => {
            try {

                const email = req.params.email;
                const user = await usersCollection.findOne({ email });

                if (!user) {
                    return res.status(404).send({ error: 'User not found' });
                }

                res.send(user);
            } catch (error) {
                console.error('Error fetching user:', error);
                res.status(500).send({ error: 'Failed to fetch user' });
            }
        });



        // update profile data by email
        app.patch('/users/profile', verifyFirebaseToken, async (req, res) => {
            const { email, ...updateData } = req.body;

            if (!email) {
                return res.status(400).send({ error: 'Email is required' });
            }

            const result = await usersCollection.updateOne(
                { email },
                { $set: updateData }
            );

            if (result.modifiedCount === 0) {
                return res.status(404).send({ error: 'User not found or no changes made' });
            }

            res.send({ success: true });
        });


        // GET: User Profile
        app.get('/usersProfile/:id', async (req, res) => {
            const id = req.params.id;
            const user = await usersCollection.findOne({ _id: new ObjectId(id) });
            res.send(user);
        });


        // get all users

        // GET: Grouped users by role
        app.get('/users', async (req, res) => {
            try {
                // if (req.decoded.role !== 'admin') {
                //     return res.status(403).send({ error: 'Access denied' });
                // }
                const users = await usersCollection.find().project({ password: 0 }).toArray();
                res.send(users);
            } catch (err) {
                res.status(500).send({ error: 'Server error' });
            }
        });


        // PATCH: Update user role
        app.patch('/users/:id/role', verifyFirebaseToken, async (req, res) => {
            try {
                // if (req.decoded.role !== 'admin') {
                //     return res.status(403).send({ error: 'Access denied' });
                // }

                const id = req.params.id;
                const { role } = req.body;

                if (!['admin', 'volunteer', 'donor'].includes(role)) {
                    return res.status(400).send({ error: 'Invalid role' });
                }

                if (role === 'admin') {
                    const adminCount = await usersCollection.countDocuments({ role: 'admin' });
                    if (adminCount >= 3) {
                        return res.status(400).send({ error: 'Maximum 3 admins allowed' });
                    }
                }

                const result = await usersCollection.updateOne({ _id: new ObjectId(id) }, { $set: { role } });
                res.send(result);
            } catch (error) {
                console.error(error);
                res.status(500).send({ error: 'Internal server error' });
            }
        });



        // PATCH: Update user status (active/blocked)
        app.patch('/users/:id/status', verifyFirebaseToken, async (req, res) => {
            try {
                // if (req.decoded.role !== 'admin') {
                //     return res.status(403).send({ error: 'Access denied' });
                // }

                const id = req.params.id;
                const { status } = req.body;

                if (!['active', 'blocked'].includes(status)) {
                    return res.status(400).send({ error: 'Invalid status' });
                }

                const result = await usersCollection.updateOne({ _id: new ObjectId(id) }, { $set: { status } });
                res.send(result);
            } catch (error) {
                console.error(error);
                res.status(500).send({ error: 'Internal server error' });
            }
        });


        // -----------------------------------------------------------------------------------------------------


        // POST: Create a new donation request
        app.post('/donations', verifyFirebaseToken, async (req, res) => {
            try {
                const donation = req.body;

                // Required fields can be validated here
                donation.status = 'pending';
                donation.createdAt = new Date().toISOString();

                const result = await donationsCollection.insertOne(donation);
                res.send({ insertedId: result.insertedId });
            } catch (error) {
                console.error('Error creating donation request:', error);
                res.status(500).send({ error: 'Failed to create donation request' });
            }
        });


        app.get('/donations', async (req, res) => {
            try {
                const search = req.query.search || '';
                const bloodGroup = req.query.bloodGroup || '';
                const sort = req.query.sort === 'desc' ? -1 : 1;
                const limit = parseInt(req.query.limit) || 3;
                const page = parseInt(req.query.page) || 1;

                // Build dynamic query
                const query = {};

                if (search) {
                    query.$or = [
                        { hospitalName: { $regex: search, $options: 'i' } },
                        { recipientName: { $regex: search, $options: 'i' } },
                    ];
                }

                if (bloodGroup) {
                    query.bloodGroup = bloodGroup; // now properly received as A+, O-, etc.
                }

                const count = await donationsCollection.countDocuments(query);

                const data = await donationsCollection
                    .find(query)
                    .sort({ createdAt: sort })
                    .skip((page - 1) * limit)
                    .limit(limit)
                    .toArray();

                res.send({ count, data });
            } catch (error) {
                console.error('Donation fetch error:', error);
                res.status(500).json({ error: 'Failed to fetch donation requests' });
            }
        });



        // get recent pending donation requests by descending order
        app.get('/donations/recent/limit', async (req, res) => {
            try {
                const recentDonations = await donationsCollection
                    .find({ status: 'pending' })
                    .sort({ createdAt: -1 })
                    .limit(4)
                    .toArray();
                res.send(recentDonations);
            } catch (error) {
                console.error('Error fetching recent donations:', error);
                res.status(500).send({ error: 'Failed to fetch recent donations' });
            }
        });




        // GET: Get user donation requests with search & pagination
        app.get('/donations/user', verifyFirebaseToken, async (req, res) => {
            const email = req.query.email;
            const search = req.query.search || '';
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 5;
            const skip = (page - 1) * limit;

            const filter = {
                requesterEmail: email,
                $or: [
                    { bloodGroup: { $regex: search, $options: 'i' } },
                    { district: { $regex: search, $options: 'i' } },
                    { upazila: { $regex: search, $options: 'i' } }
                ]
            };

            const total = await donationsCollection.countDocuments(filter);
            const requests = await donationsCollection
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray();

            res.send({ requests, total });
        });

        // [GET] /donations/incoming?email=donor@gmail.com&page=1&limit=5
        app.get('/donations/incoming', verifyFirebaseToken, async (req, res) => {
            try {
                const email = req.query.email;
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 5;

                const query = { donorEmail: email };

                const total = await donationsCollection.countDocuments(query);

                const requests = await donationsCollection
                    .find(query)
                    .sort({ createdAt: -1 })
                    .skip((page - 1) * limit)
                    .limit(limit)
                    .toArray();

                res.send({ requests, total });
            } catch (error) {
                console.error('Error fetching incoming requests:', error);
                res.status(500).send({ error: 'Failed to fetch incoming requests' });
            }
        });


        // // GET: 3 Recent Donation Requests by Logged-in Donor
        app.get('/donations/recent', verifyFirebaseToken, async (req, res) => {
            const email = req.decoded.email;
            const recent = await donationsCollection
                .find({ requesterEmail: email })
                .sort({ createdAt: -1 })
                .limit(3)
                .toArray();
            res.send(recent);
        });

        // update donation request by id
        app.patch('/donations/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;
            const { status, donatedBy } = req.body;

            if (status !== 'fulfilled') {
                return res.status(400).json({ error: 'Status must be fulfilled' });
            }

            const updateData = {
                status,
                donatedBy: {
                    ...donatedBy,
                    donatedAt: new Date(),
                },
            };

            try {
                const result = await donationsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: updateData }
                );

                if (result.matchedCount === 0) {
                    return res.status(404).json({ error: 'Donation request not found' });
                }

                res.json({ message: 'Donation marked as fulfilled' });
            } catch (error) {
                res.status(500).json({ error: error.message });
            }
        });

        // GET donation logs by donor email
        app.get('/donations/logs', verifyFirebaseToken, async (req, res) => {
            const email = req.query.email;
            if (!email) {
                return res.status(400).json({ error: 'Email query parameter required' });
            }

            try {
                const logs = await donationsCollection
                    .find({ 'donatedBy.email': email, status: 'fulfilled' }) // ✅ Uses new `donatedBy.email`
                    .sort({ createdAt: -1 })
                    .toArray();

                res.json(logs);
            } catch (error) {
                res.status(500).json({ error: error.message });
            }
        });



        // delete donation request by id
        app.delete('/donations/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };

            const result = await donationsCollection.deleteOne(query);
            res.send(result);
        })


        /*=====================================Admin======================================================*/

        // admin stats
        app.get('/admin/stats', verifyFirebaseToken, async (req, res) => {
            try {
                const totalUsers = await usersCollection.countDocuments();
                const totalAdmins = await usersCollection.countDocuments({ role: 'admin' });
                const totalVolunteers = await usersCollection.countDocuments({ role: 'volunteer' });
                const totalDonors = await usersCollection.countDocuments({ role: 'donor' });

                const totalRequests = await donationsCollection.countDocuments();
                const pendingRequests = await donationsCollection.countDocuments({ status: 'pending' });

                const successfulRequests = await donationsCollection.countDocuments({ status: 'fulfilled' });

                const totalFunding = await fundingCollection.countDocuments();
                // get total funding amount from funding collection
                const totalFundingAmount = await fundingCollection.aggregate([
                    { $group: { _id: null, totalAmount: { $sum: '$amount' } } }
                ]).toArray();

                res.send({
                    totalUsers,
                    totalAdmins,
                    totalVolunteers,
                    totalDonors,
                    totalRequests,
                    successfulRequests,
                    pendingRequests,
                    totalFunding,
                    totalFundingAmount: totalFundingAmount[0]?.totalAmount || 0
                });
            } catch (err) {
                res.status(500).json({ error: err.message });
            }
        });

        app.get('/public/stats', async (req, res) => {
            try {
                const totalUsers = await usersCollection.countDocuments();
                const totalRequests = await donationsCollection.countDocuments();

                const successfulRequests = await donationsCollection.countDocuments({ status: 'fulfilled' });

                const totalFunding = await fundingCollection.countDocuments();


                res.send({
                    totalUsers,
                    totalRequests,
                    successfulRequests,
                    totalFunding,
                });
            } catch (err) {
                res.status(500).json({ error: err.message });
            }
        });

        // admin: Get all donation requests with pagination and sorting

        app.get('/admin/donations', verifyFirebaseToken, async (req, res) => {
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 10;
            const search = req.query.search || '';
            const status = req.query.status;
            const sortOrder = req.query.sort === 'asc' ? 1 : -1;

            const query = {
                $or: [
                    { district: { $regex: search, $options: 'i' } },
                    { bloodGroup: { $regex: search, $options: 'i' } },
                    { recipientName: { $regex: search, $options: 'i' } },
                ],
            };

            if (status && status !== 'all') {
                query.status = status;
            }

            const total = await donationsCollection.countDocuments(query);
            const requests = await donationsCollection
                .find(query)
                .sort({ createdAt: sortOrder })
                .skip((page - 1) * limit)
                .limit(limit)
                .toArray();

            res.send({ requests, total });
        });


        app.patch('/admin/donations/:id/status', verifyFirebaseToken, async (req, res) => {
            try {
                // if (req.decoded.role !== 'admin') {
                //     return res.status(403).send({ error: 'Access denied' });
                // }

                const id = req.params.id;
                const { status } = req.body;

                const result = await donationsCollection.updateOne(
                    { _id: new ObjectId(id) },
                    { $set: { status } }
                );

                res.send(result);
            } catch (error) {
                console.error('Status update error:', error);
                res.status(500).send({ error: 'Internal server error' });
            }
        });


        // GET /volunteer/donations
        app.get('/volunteer/donations', verifyFirebaseToken, async (req, res) => {
            try {
                
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 10;
                const sortOrder = req.query.sort === 'asc' ? 1 : -1;

                const skip = (page - 1) * limit;

                const query = {}; // Volunteers can view all donations
                const total = await donationsCollection.countDocuments(query);
                const donations = await donationsCollection
                    .find(query)
                    .sort({ createdAt: sortOrder })
                    .skip(skip)
                    .limit(limit)
                    .toArray();

                res.send({ count: total, donations });
            } catch (err) {
                console.error('Volunteer GET donations error:', err);
                res.status(500).send({ message: 'Internal Server Error' });
            }
        });

        // PATCH /volunteer/donations/:id
        app.patch('/volunteer/donations/:id', verifyFirebaseToken, async (req, res) => {
            try {
                const user = req.decoded;

                const id = req.params.id;
                const { status } = req.body;

                if (status !== 'fulfilled') {
                    return res.status(400).send({ message: 'Invalid status update' });
                }

                const result = await donationsCollection.updateOne(
                    { _id: new ObjectId(id), status: { $ne: 'fulfilled' } },
                    { $set: { status, fulfilledBy: user.email, fulfilledAt: new Date() } }
                );

                if (result.modifiedCount === 0) {
                    return res.status(404).send({ message: 'No document updated' });
                }

                res.send({ message: 'Status updated to fulfilled' });
            } catch (error) {
                console.error('Error updating status:', error);
                res.status(500).send({ error: 'Internal Server Error' });
            }
        });




        // -----------------------------------------------------------------------

        app.post('/blogs', verifyFirebaseToken, async (req, res) => {
            const blog = req.body;
            blog.createdAt = new Date();

            const result = await blogsCollection.insertOne(blog);
            res.send(result);
        });

        // update a blog
        app.put('/blogs/:id', async (req, res) => {
            const id = req.params.id;
            const { title, content, image } = req.body;

            const result = await blogsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: { title, content, image } }
            );

            res.send(result);
        });

        app.patch('/blogs/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;
            const updates = req.body;

            const result = await blogsCollection.updateOne(
                { _id: new ObjectId(id) },
                { $set: updates }
            );
            res.send(result);
        });

        // delete a blog
        app.delete('/blogs/:id', verifyFirebaseToken, async (req, res) => {
            const id = req.params.id;

            const result = await blogsCollection.deleteOne({ _id: new ObjectId(id) });
            res.send(result);
        });

        // admin: Get all blogs with search and pagination
        app.get('/admin/blogs', verifyFirebaseToken, async (req, res) => {
            try {
                // if (req.decoded.role !== 'admin') {
                //     return res.status(403).send({ error: 'Access denied' });
                // }

                const search = req.query.search?.trim() || '';
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 10;
                const skip = (page - 1) * limit;

                const filter = search
                    ? { title: { $regex: search, $options: 'i' } }
                    : {};

                const total = await blogsCollection.countDocuments(filter);
                const blogs = await blogsCollection
                    .find(filter)
                    .skip(skip)
                    .limit(limit)
                    .sort({ createdAt: -1 })
                    .toArray();

                res.send({ total, blogs });
            } catch (err) {
                console.error(err);
                res.status(500).send({ error: 'Internal server error' });
            }
        });


        app.get('/blogs', async (req, res) => {
            const search = req.query.search || '';
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 6;

            const query = {
                title: { $regex: search, $options: 'i' },
            };

            const total = await blogsCollection.countDocuments(query);
            const blogs = await blogsCollection
                .find(query)
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .toArray();

            res.send({ blogs, total });
        });

        app.get('/blogs/:id', async (req, res) => {
            const id = req.params.id;
            try {
                const blog = await blogsCollection.findOne({ _id: new ObjectId(id) });
                if (!blog) {
                    return res.status(404).send({ message: 'Blog not found' });
                }
                res.send(blog);
            } catch (err) {
                res.status(500).send({ message: 'Error fetching blog' });
            }
        });

        // --------------------------------------------------------------------------


        // stripe
        // server.js or routes/payments.js
        app.post('/create-payment-intent', async (req, res) => {
            const { amount } = req.body;

            try {
                if (!amount || amount <= 0) {
                    return res.status(400).json({ error: 'Invalid amount' });
                }

                const paymentIntent = await stripe.paymentIntents.create({
                    amount: Math.round(amount * 100), // convert to cents
                    currency: 'usd',
                    payment_method_types: ['card'],
                });

                res.send({ clientSecret: paymentIntent.client_secret });
            } catch (err) {
                console.error(err);
                res.status(500).json({ error: err.message });
            }
        });


        // save fundings to db 
        app.post('/fundings', async (req, res) => {
            try {
                const funding = req.body;
                funding.createdAt = new Date();

                const result = await fundingCollection.insertOne(funding);
                res.send(result);
            } catch (err) {
                res.status(500).json({ error: 'Failed to save funding.' });
            }
        });


        app.get('/fundings', verifyFirebaseToken, async (req, res) => {
            try {
                const email = req.query.email;
                const query = email ? { email } : {};
                const fundings = await fundingCollection.find(query).sort({ createdAt: -1 }).toArray();
                res.send(fundings);
            } catch (err) {
                res.status(500).json({ error: 'Failed to fetch fundings.' });
            }
        });

        app.get('/fundings/all', async (req, res) => {
            const search = req.query.search || '';
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 10;
            const query = {
                $or: [
                    { email: { $regex: search, $options: 'i' } },
                    { name: { $regex: search, $options: 'i' } },
                ],
            };

            const cursor = fundingCollection.find(query);
            const total = await cursor.count();
            const fundings = await cursor
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .toArray();

            res.send({ fundings, total });
        });



        // Send a ping to confirm a successful connection
        await client.db("admin").command({ ping: 1 });
        console.log("Pinged your deployment. You successfully connected to MongoDB!");
    } finally {
        // Ensures that the client will close when you finish/error
        // await client.close();
    }
}
run().catch(console.dir);


app.get('/', (req, res) => {
    res.send('Blood.net server is running')
})
// start the server
app.listen(port, () => {
    console.log(`Blood.net server is running on port`, port);
})




